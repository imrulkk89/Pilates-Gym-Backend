import * as crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import { LegalDocumentType, PriceType, User } from '@prisma/client';
import * as argon2 from 'argon2';
import * as Sentry from '@sentry/nestjs';
import { format } from 'date-fns';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { UsersService } from 'src/users/users.service';
import { AuthDto } from './dto/auth.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { ResetPasswordDto } from './dto/resetPassword.dto';
import { getIdentifyMetrics } from 'src/segment/common/metrics';
import { UserWithSubscriptionCountry } from 'src/users/types';
import { EmailDto } from 'src/users/dto/email.dto';
import { SegmentEventNames } from 'src/segment/common/events';
import {
  SubscriptionItemDto,
  SubscriptionResponseDto,
} from 'src/subscriptions/dto/response/subscription-response.dto';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

type Token = {
  accessToken: string;
  refreshToken: string;
};

// Keep in sync with CLICK_ID_PARAMS / BROWSER_ID_PARAMS in src/scripts/scripts/pricingWidget.ts
const ALLOWED_TRACKING_KEYS = new Set([
  'fbclid',
  'fbc',
  'gclid',
  'gclsrc',
  'dclid',
  'ttclid',
  'msclkid',
  'li_fat_id',
  'twclid',
  'ScCid',
  'epik',
  'fbp',
]);

function sanitizeTrackingIds(raw: object | undefined): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (ALLOWED_TRACKING_KEYS.has(key) && typeof value === 'string') {
      result[key] = value;
    }
  }
  return result;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly subscriptionService: SubscriptionsService,
    private readonly socketlabsService: SocketlabsService,
    private readonly analyticsService: AnalyticsService,
  ) {}

  async register(createUserDto: CreateUserDto) {
    try {
      //Hash password
      const hashedPassword: string = await this.hashData(
        createUserDto.password,
      );
      const newUser: UserWithSubscriptionCountry =
        await this.usersService.create({
          ...createUserDto,
          password: hashedPassword,
        });

      if (createUserDto.accept_terms_privacy) {
        try {
          await this.usersService.acceptLegalDocument(
            newUser.id,
            LegalDocumentType.TERMS_CONDITIONS,
          );
        } catch (error) {
          Sentry.withScope((scope) => {
            scope.setTransactionName(
              'Signup - Accept legal document DB update',
            );
            scope.setExtras({
              userId: newUser.id,
              type: LegalDocumentType.TERMS_CONDITIONS,
            });
            Sentry.captureException(error);
          });
        }
      }

      // Alias (i.e. merge) Segment IDs from CMS site
      // Alias MUST be called before Identify
      if (createUserDto.segment_id) {
        try {
          await this.analyticsService.alias(
            newUser.id,
            createUserDto.segment_id,
          );
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Segment error')
            .captureException(error);
        }
      }

      // Fully Identify user on backend to avoid "Do not Track" systems
      // This will also add to Klaviyo default email list via Segment
      try {
        let userDetails = await getIdentifyMetrics(newUser.id, {
          isSignup: true,
        });

        // Add utm params and landing url if they exist
        if (createUserDto.landing_url) {
          userDetails.landing_url = createUserDto.landing_url;
        }

        if (createUserDto.utm_params) {
          userDetails = {
            ...userDetails,
            ...createUserDto.utm_params,
          };
        }

        // Set original studio, for tracking signup studio vs. changes
        userDetails.original_studio = newUser.subscription?.studio?.name;

        // Set booleans for future and trial members
        userDetails.future_member_at_signup =
          newUser.subscription?.initial_status === SubscriptionStatus.FUTURE;
        userDetails.trial_member_at_signup =
          newUser.subscription?.initial_status === SubscriptionStatus.IN_TRIAL;

        await this.analyticsService.identify(newUser.id, userDetails);
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Segment error')
          .captureException(error);
      }

      const token: Token = await this.getTokens(newUser.id, newUser.email);
      await this.updateRefreshToken(newUser.id, token.refreshToken);

      const subscription = await this.subscriptionService.findByUserId(
        newUser.id,
      );

      // Send Signup event on Segment
      try {
        const plan = subscription.subscription_items.find(
          (i: SubscriptionItemDto) => i.type === PriceType.PLAN,
        );

        await this.analyticsService.track(
          'SIGNUP',
          { userId: newUser.id },
          {
            sign_up_date: newUser.created_at,
            studio_opening_date:
              subscription.studio.capacity_settings.launch_date,
            studio_id: subscription.studio_id,
            studio: subscription.studio.name,
            plan: plan.price.chargebee.name,
            plan_cadence: subscription.billing_period,
            all_access: subscription.all_access,
            subscription_create_date: subscription.created_at,
            membership_start_date: subscription.start_date,
            country: newUser.country.name,
            region_code: newUser.country.country_code,
            region: newUser.country.name,
            membership_status: subscription.status,
            invite_flow_type: newUser.inviter?.invite_flow_type ?? null,
          },
        );

        if (subscription.status === 'active') {
          await this.analyticsService.track(
            SegmentEventNames.SUB_ACTIVATED,
            { userId: subscription.user.id },
            {
              studio_id: subscription.studio_id,
              studio: subscription.studio.name,
              plan: plan.price.chargebee.name,
              plan_cadence: subscription.billing_period,
              all_access: !!subscription.all_access,
              membership_end_date: subscription.end_date,
              membership_start_date: subscription.start_date,
              membership_status: subscription.status,
              country: subscription.user.country.name,
              region_code: subscription.user.country.country_code,
              region: subscription.user.country.name,
              invite_flow_type: newUser.inviter?.invite_flow_type ?? null,
            },
          );
        }

        // Send Facebook CAPI event
        await this.analyticsService.track(
          'Order Completed', // default trigger on Segment
          { userId: newUser.id },
          {
            action_source: 'website', // All signups happen on web for now
            event_time: new Date(), // Date + time of signup
            user_data: {
              ...sanitizeTrackingIds(createUserDto.click_ids),
              ...sanitizeTrackingIds(createUserDto.browser_ids),
              em: newUser.email.toLowerCase(),
              fn: newUser.first_name.toLowerCase(),
              ln: newUser.last_name.toLowerCase(),
              db: format(newUser.birth_date, 'yyyyMMdd'), // formatted date
              ph: newUser.phone, // Phone number - must include country code and exclude symbols (e.g. 1234567890)
              country: newUser.country.name, // Requires lowercase, 2-letter codes
              client_user_agent: createUserDto.client_user_agent,
              region_code: newUser.country.country_code,
              region: newUser.country.name,
            },
            content_ids: subscription.subscription_items.map(
              (i) => i.price.price_id,
            ), // TikTok property
            content_type: 'product', // TikTok property
            description: plan.price.chargebee.name, // TikTok property
            currency: plan.price.currency, // ISO 4217 string
            value: plan.price.price / 100.0, // float, e.g. 99.00
          },
        );
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Segment')
          .captureException(error);
      }

      await this.socketlabsService.sendWelcomeEmail(newUser, {
        studio_name: subscription.studio.name,
      });

      return {
        ...token,
        subscription,
      };
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Signup')
        .captureException(error);

      if (error instanceof HttpException) {
        throw error;
      }

      throw new HttpException(
        error?.error_msg ?? 'Error signing up',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  async checkEmail(emailDto: EmailDto) {
    try {
      //check if user exists
      const userExist: User = await this.usersService.findUserByEmail(
        emailDto.email,
      );

      if (userExist) {
        throw new BadRequestException(
          'An account already exists with this email address.',
        );
      }

      return { valid_email: true };
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  async checkInviteCode(inviteCode: string) {
    try {
      //check if user exists
      const userExist: User =
        await this.usersService.findUserByInviteCode(inviteCode);

      if (!userExist) {
        throw new BadRequestException(
          'Invalid invite link: The inviter is not a valid user',
        );
      }

      return { inviter_id: userExist.id };
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  async login(data: AuthDto) {
    //check if user exist or not
    const user: User = await this.usersService.findUserByEmail(data.email);
    if (!user)
      throw new BadRequestException(
        'No account exists with this email address.',
      );

    const passwordMatch = await argon2.verify(user.password, data.password);
    if (!passwordMatch) throw new BadRequestException('Password is incorrect!');

    const token: Token = await this.getTokens(user.id, user.email);
    await this.updateRefreshToken(user.id, token.refreshToken);
    const subscription: SubscriptionResponseDto =
      await this.subscriptionService.findByUserId(user.id);

    // Identify user on login
    try {
      const userDetails = await getIdentifyMetrics(user.id);
      await this.analyticsService.identify(user.id, userDetails);
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Segment error')
        .captureException(error);
    }

    return {
      ...token,
      subscription,
    };
  }

  async logout(userId: string) {
    await this.usersService.update(userId, { refresh_token: null });
    return { message: 'Logout successful' };
  }

  async refreshTokens(userId: string, refreshToken: string) {
    const user = await this.usersService.findUserById(userId);
    if (!user || !user.refresh_token) {
      Sentry.captureEvent({
        transaction: 'Refresh token request',
        type: 'feedback',
        level: 'error',
        message: 'no user or no refresh token provided',
        extra: {
          user,
        },
      });
      throw new ForbiddenException('Access Denied!');
    }

    const refreshTokenMatches = await argon2.verify(
      user.refresh_token,
      refreshToken,
    );
    if (!refreshTokenMatches) {
      Sentry.captureEvent({
        transaction: 'Refresh token request',
        type: 'feedback',
        level: 'error',
        message: 'user refresh token and db refresh token does not match',
        extra: {
          user,
          refreshTokenMatches,
          refreshToken,
          userRefreshToken: user.refresh_token,
        },
      });
      throw new ForbiddenException('Access Denied!');
    }

    const token: Token = await this.getTokens(user.id, user.email);
    await this.updateRefreshToken(user.id, token.refreshToken);
    return token;
  }

  hashData(data: string) {
    return argon2.hash(data);
  }

  async getTokens(userId: string, email: string) {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: userId,
          email,
        },
        {
          secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
          expiresIn: this.configService.get<string>(
            'JWT_ACCESS_TOKEN_EXPIRES_IN',
            '8h',
          ),
        },
      ),
      this.jwtService.signAsync(
        {
          sub: userId,
          email,
        },
        {
          secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
          expiresIn: this.configService.get<string>(
            'JWT_REFRESH_TOKEN_EXPIRES_IN',
            '90d',
          ),
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
    };
  }

  async updateRefreshToken(userId: string, refreshToken: string) {
    const hashedRefreshToken = await this.hashData(refreshToken);
    await this.usersService.update(userId, {
      refresh_token: hashedRefreshToken,
    });
  }

  async requestPasswordReset(email: string) {
    // Find user
    const user = await this.usersService.findUserByEmail(email);
    if (!user) {
      throw new BadRequestException('User does not exist!');
    }

    // Create JWT with 15m expiry - use userId and email
    const jwt = await this.jwtService.signAsync(
      {
        sub: user.id,
        email,
      },
      {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
        expiresIn: '2d',
      },
    );

    // Send email with unhashed jwt in link query string
    await this.socketlabsService.sendPasswordResetEmail(user, {
      reset_link: `${this.configService.get<string>('CLIENT_URL')}/reset-password?token=${jwt}`,
    });

    // Save JWT to reset_token field
    await this.usersService.update(user.id, {
      reset_token: jwt,
    });
  }

  async resetPassword({ token, password }: ResetPasswordDto) {
    // Find user with hashed token
    const user = await this.usersService.findUserByResetToken(token);

    if (!user) {
      throw new BadRequestException('User does not exist!');
    }

    // TODO: Use db transaction to prevent race conditions
    // Check if token is expired
    const isValid = await this.jwtService.verifyAsync(token, {
      secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
    });

    // Update user with new hashed password + set reset_token to null
    if (isValid) {
      const hashedPassword = await this.hashData(password);
      const updatedUser = await this.usersService.update(user.id, {
        password: hashedPassword,
        reset_token: null,
      });

      return updatedUser;
    }
  }

  async removeUser(userId: string) {
    const user = await this.usersService.findUserById(userId);

    if (!user) {
      throw new BadRequestException('User does not exist!');
    }

    try {
      // Set deleted_at flag on user + cancel chargebee sub
      const removedUser = await this.usersService.removeUser(userId);

      if (!removedUser.deleted_at)
        throw new HttpException(
          'Could not delete the user',
          HttpStatus.NOT_MODIFIED,
        );

      try {
        // No userId here as this is a deleted user for GDPR reasons
        // But Segment requires at least an anonymousId
        const anonymousId = randomUUID();

        await this.analyticsService.track(
          'DELETE_ACCOUNT',
          { anonymousId },
          {
            studio_id: removedUser.subscription.studio_id,
            studio: removedUser.subscription.studio.name,
            plan: removedUser.subscription.chargebee.name,
            plan_cadence: removedUser.subscription.billing_period,
            all_access: removedUser.subscription.all_access,
            subscription_create_date: removedUser.subscription.created_at,
            membership_start_date: removedUser.subscription.start_date,
            country: removedUser.country.name,
            membership_status_at_time_of_deletion: user.subscription.status,
            currently_free_trial:
              user.subscription.status === SubscriptionStatus.IN_TRIAL,
            is_future_membership:
              user.subscription.status === SubscriptionStatus.FUTURE,
            region_code: removedUser.country.country_code,
            region: removedUser.country.name,
          },
        );
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Segment')
          .captureException(error);
      }

      return {
        message: 'User account deleted successfully!',
      };
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Delete user')
        .captureException(error);
      throw new HttpException(
        error?.error_msg ?? 'Error deleting user',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  async registerDevice(userId: string, deviceId: string) {
    try {
      const secret = crypto.randomBytes(32).toString('base64');

      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.deviceKey.findUnique({
          where: { deviceId },
        });

        if (existing && existing.userId !== userId) {
          throw new ConflictException(
            'Device is already registered to another user',
          );
        }

        if (existing) {
          await tx.deviceKey.update({
            where: { deviceId },
            data: { secretKey: secret },
          });
        } else {
          await tx.deviceKey.create({
            data: { userId, deviceId, secretKey: secret },
          });
        }
      });

      return { secret };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      Sentry.withScope((scope) => {
        scope.setTransactionName('Biometric register device');
        scope.setExtras({ userId, deviceId });
        Sentry.captureException(error);
      });
      throw new HttpException(
        'Biometric registration failed',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async createBiometricChallenge(deviceId: string) {
    try {
      const device = await this.prisma.deviceKey.findUnique({
        where: { deviceId },
      });

      if (!device) {
        throw new NotFoundException('Device not registered');
      }

      const nonce = crypto.randomBytes(32).toString('base64url');

      const challenge = await this.prisma.biometricChallenge.create({
        data: {
          deviceId,
          nonce,
          used: false,
          expiresAt: new Date(Date.now() + 60_000),
        },
      });

      return { challengeId: challenge.id, challenge: nonce };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      Sentry.withScope((scope) => {
        scope.setTransactionName('Biometric challenge');
        scope.setExtras({ deviceId });
        Sentry.captureException(error);
      });
      throw new HttpException(
        'Biometric challenge failed',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async verifyBiometricChallenge(
    challengeId: string,
    signature: string,
    deviceId: string,
  ) {
    try {
      const claimed = await this.prisma.biometricChallenge.updateMany({
        where: {
          id: challengeId,
          deviceId,
          used: false,
          expiresAt: { gte: new Date() },
        },
        data: { used: true },
      });

      if (claimed.count === 0) {
        const ch = await this.prisma.biometricChallenge.findUnique({
          where: { id: challengeId },
        });

        if (!ch || ch.deviceId !== deviceId) {
          throw new BadRequestException('Invalid challenge');
        }
        if (ch.used) {
          throw new BadRequestException('Challenge already used');
        }
        throw new BadRequestException('Challenge expired');
      }

      const updated = await this.prisma.biometricChallenge.findUnique({
        where: { id: challengeId },
      });

      const device = await this.prisma.deviceKey.findUnique({
        where: { deviceId },
        include: { user: true },
      });

      if (!device) {
        throw new BadRequestException('Device not registered');
      }

      const expected = crypto
        .createHmac(
          'sha256',
          new Uint8Array(Buffer.from(device.secretKey, 'base64')),
        )
        .update(new Uint8Array(Buffer.from(updated.nonce, 'base64url')))
        .digest('base64');

      const expectedBuf = new Uint8Array(Buffer.from(expected));
      const signatureBuf = new Uint8Array(Buffer.from(signature));

      if (expectedBuf.length !== signatureBuf.length) {
        throw new UnauthorizedException('Invalid signature');
      }

      const valid = crypto.timingSafeEqual(expectedBuf, signatureBuf);

      if (!valid) {
        throw new UnauthorizedException('Invalid signature');
      }

      const token = await this.getTokens(device.userId, device.user.email);
      await this.updateRefreshToken(device.userId, token.refreshToken);
      const subscription = await this.subscriptionService.findByUserId(
        device.userId,
      );

      this.cleanupExpiredChallenges();

      return { ...token, subscription };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      Sentry.withScope((scope) => {
        scope.setTransactionName('Biometric verify');
        scope.setExtras({ challengeId, deviceId });
        Sentry.captureException(error);
      });
      throw new HttpException(
        'Biometric verification failed',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private async cleanupExpiredChallenges() {
    await this.prisma.biometricChallenge
      .deleteMany({
        where: {
          OR: [{ used: true }, { expiresAt: { lt: new Date() } }],
        },
      })
      .catch((error) => {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Biometric cleanup expired challenges');
          Sentry.captureException(error);
        });
      });
  }

  async revokeDevice(userId: string, deviceId: string) {
    try {
      const result = await this.prisma.deviceKey.deleteMany({
        where: { deviceId, userId },
      });

      if (result.count === 0) {
        throw new NotFoundException('Device not found');
      }

      return { success: true };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      Sentry.withScope((scope) => {
        scope.setTransactionName('Biometric revoke device');
        scope.setExtras({ userId, deviceId });
        Sentry.captureException(error);
      });
      throw new HttpException(
        'Biometric revocation failed',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
