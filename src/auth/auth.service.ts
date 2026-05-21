import * as crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { LegalDocumentType, Prisma, PriceType, User } from '@prisma/client';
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
import { ProveSourceService } from 'src/provesource/provesource.service';
import { ResetPasswordDto } from './dto/resetPassword.dto';
import { getIdentifyMetrics } from 'src/segment/common/metrics';
import { UserWithSubscriptionCountry } from 'src/users/types';
import { EmailDto } from 'src/users/dto/email.dto';
import { SegmentEventNames } from 'src/segment/common/events';
import { sanitizeTrackingIds } from 'src/segment/common/tracking-ids';
import { parseConfigInt } from 'src/helpers/config-parser';
import {
  DeviceKeyConfigError,
  decryptDeviceSecret,
  encryptDeviceSecret,
} from './device-key-crypto';
import {
  SubscriptionItemDto,
  SubscriptionResponseDto,
} from 'src/subscriptions/dto/response/subscription-response.dto';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { ActivityService } from 'src/activity/activity.service';

type Token = {
  accessToken: string;
  refreshToken: string;
};

@Injectable()
export class AuthService {
  private static readonly MAX_SESSIONS_PER_USER = 25;
  private static readonly TOKEN_GRACE_PERIOD_MS = 60_000;
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly subscriptionService: SubscriptionsService,
    private readonly socketlabsService: SocketlabsService,
    private readonly analyticsService: AnalyticsService,
    private readonly proveSourceService: ProveSourceService,
    private readonly activityService: ActivityService,
  ) {}

  // ── Session CRUD ───────────────────────────────────────────────────

  async createSession(
    userId: string,
    email: string,
    options?: {
      deviceName?: string;
      ipAddress?: string;
      tx?: Prisma.TransactionClient;
    },
  ): Promise<Token> {
    const client = options?.tx ?? this.prisma;
    const sessionId = randomUUID();
    const tokens = await this.getTokens(userId, email, sessionId);
    const hashedToken = await this.hashData(tokens.refreshToken);
    const refreshTokenExpiryDays = parseConfigInt(
      this.configService.get<string>('JWT_REFRESH_TOKEN_EXPIRES_IN', '90d'),
      90,
    );
    const expiresAt = new Date(
      Date.now() + refreshTokenExpiryDays * 24 * 60 * 60 * 1000,
    );

    const sessionCount = await client.userSessions.count({
      where: { user_id: userId },
    });
    if (sessionCount >= AuthService.MAX_SESSIONS_PER_USER) {
      const oldest = await client.userSessions.findFirst({
        where: { user_id: userId },
        orderBy: { last_active_at: 'asc' },
      });
      if (oldest) {
        await client.userSessions.delete({ where: { id: oldest.id } });
      }
    }

    await client.userSessions.create({
      data: {
        id: sessionId,
        user_id: userId,
        refresh_token: hashedToken,
        device_name: options?.deviceName,
        ip_address: options?.ipAddress,
        expires_at: expiresAt,
        last_active_at: new Date(),
        created_at: new Date(),
      },
    });

    return tokens;
  }

  async rotateSessionToken(
    sessionId: string,
    newRefreshToken: string,
    options?: { tx?: Prisma.TransactionClient },
  ): Promise<void> {
    const client = options?.tx ?? this.prisma;
    const session = await client.userSessions.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      throw new ForbiddenException('Access Denied!');
    }

    const hashedToken = await this.hashData(newRefreshToken);

    await client.userSessions.update({
      where: { id: sessionId },
      data: {
        previous_refresh_token: session.refresh_token,
        refresh_token: hashedToken,
        token_rotated_at: new Date(),
        last_active_at: new Date(),
      },
    });
  }

  async deleteSession(
    sessionId: string,
    userId: string,
    options?: { tx?: Prisma.TransactionClient },
  ): Promise<void> {
    const client = options?.tx ?? this.prisma;
    try {
      await client.userSessions.delete({
        where: { id: sessionId, user_id: userId },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        return;
      }
      throw error;
    }
  }

  async deleteAllSessions(
    userId: string,
    options?: { tx?: Prisma.TransactionClient },
  ): Promise<void> {
    const client = options?.tx ?? this.prisma;
    await client.userSessions.deleteMany({ where: { user_id: userId } });
  }

  // ── Auth flows ─────────────────────────────────────────────────────

  async register(
    createUserDto: CreateUserDto,
    meta?: { deviceName?: string; ipAddress?: string },
  ) {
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

      const token: Token = await this.createSession(
        newUser.id,
        newUser.email,
        meta,
      );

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

          // Send Facebook CAPI event
          await this.analyticsService.track(
            SegmentEventNames.ORDER_COMPLETED,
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
                country: newUser.country.country_code.toLowerCase(), // Requires lowercase, 2-letter codes
                postcode: newUser.postcode,
                signup_ip_address: meta?.ipAddress,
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
        }
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Segment')
          .captureException(error);
      }

      // Send signup event to ProveSource (social proof on marketing site).
      // ProveSourceService is self-contained: gates on USE_PROVESOURCE + production
      // and swallows all errors. Safe to call without a try/catch.
      const provesourcePlan = subscription.subscription_items.find(
        (i: SubscriptionItemDto) => i.type === PriceType.PLAN,
      );
      void this.proveSourceService.trackSignup(newUser.id, {
        email: newUser.email,
        firstName: newUser.first_name,
        lastName: newUser.last_name,
        timestamp: newUser.created_at.getTime(),
        productName: provesourcePlan?.price?.chargebee?.name,
      });

      await this.socketlabsService.sendWelcomeEmail(newUser, {
        studio_name: subscription.studio.name,
      });

      await this.activityService.syncAttendanceSegmentTraits(newUser.id);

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

  async login(
    data: AuthDto,
    meta?: { deviceName?: string; ipAddress?: string },
  ) {
    const user: User = await this.usersService.findUserByEmail(data.email);
    if (!user)
      throw new BadRequestException(
        'No account exists with this email address.',
      );

    const passwordMatch = await argon2.verify(user.password, data.password);
    if (!passwordMatch) throw new BadRequestException('Password is incorrect!');

    const token: Token = await this.createSession(user.id, user.email, {
      deviceName: meta?.deviceName,
      ipAddress: meta?.ipAddress,
    });
    const subscription: SubscriptionResponseDto =
      await this.subscriptionService.findByUserId(user.id);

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

  async logout(userId: string, sessionId?: string) {
    if (sessionId) {
      await this.deleteSession(sessionId, userId);
    } else {
      await this.deleteAllSessions(userId);
    }
    return { message: 'Logout successful' };
  }

  async refreshTokens(
    userId: string,
    sessionId: string | undefined,
    refreshToken: string,
  ) {
    let session: Prisma.UserSessionsGetPayload<{
      include: { user: { select: { email: true } } };
    }> | null = null;

    if (sessionId) {
      session = await this.prisma.userSessions.findFirst({
        where: {
          id: sessionId,
          user_id: userId,
          expires_at: { gt: new Date() },
        },
        include: { user: { select: { email: true } } },
      });

      if (!session) {
        Sentry.captureEvent({
          transaction: 'Refresh token request',
          level: 'error',
          message: 'Session not found for sessionId + userId',
          extra: { sessionId, userId },
        });
        throw new ForbiddenException('Access Denied!');
      }

      const tokenMatches = await argon2.verify(
        session.refresh_token,
        refreshToken,
      );

      if (!tokenMatches) {
        const withinGracePeriod =
          session.previous_refresh_token &&
          session.token_rotated_at &&
          Date.now() - session.token_rotated_at.getTime() <
            AuthService.TOKEN_GRACE_PERIOD_MS;

        if (withinGracePeriod) {
          const previousMatches = await argon2.verify(
            session.previous_refresh_token,
            refreshToken,
          );
          if (!previousMatches) {
            await this.deleteSession(sessionId, userId);
            throw new ForbiddenException('Access Denied!');
          }

          // Idempotent: mint a fresh access token but keep the current refresh
          // token as-is so concurrent retries don't invalidate each other.
          const payload = {
            sub: userId,
            email: session.user.email,
            sid: session.id,
          };
          const accessToken = await this.signJwt(
            payload,
            this.configService.get<string>('JWT_ACCESS_SECRET'),
            this.configService.get<string>('JWT_ACCESS_TOKEN_EXPIRES_IN', '8h'),
          );
          return { accessToken, refreshToken };
        } else {
          Sentry.captureEvent({
            transaction: 'Refresh token request',
            level: 'warning',
            message: 'Token reuse detected — session revoked',
            extra: { sessionId, userId },
          });
          await this.deleteSession(sessionId, userId);
          throw new ForbiddenException('Access Denied!');
        }
      }
    } else {
      // Legacy fallback: token signed before multi-session migration (no sid claim).
      const sessions = await this.prisma.userSessions.findMany({
        where: { user_id: userId, expires_at: { gt: new Date() } },
        include: { user: { select: { email: true } } },
      });

      for (const s of sessions) {
        const matches = await argon2.verify(s.refresh_token, refreshToken);
        if (matches) {
          session = s;
          break;
        }
      }

      if (!session) {
        Sentry.captureEvent({
          transaction: 'Refresh token request',
          level: 'error',
          message: 'Legacy refresh — no matching session found',
          extra: { userId, sessionCount: sessions.length },
        });
        throw new ForbiddenException('Access Denied!');
      }
    }

    const token = await this.getTokens(userId, session.user.email, session.id);
    await this.rotateSessionToken(session.id, token.refreshToken);
    return token;
  }

  hashData(data: string) {
    return argon2.hash(data);
  }

  private signJwt(
    payload: object,
    secret: string,
    expiresIn: string,
  ): Promise<string> {
    return this.jwtService.signAsync(payload, { secret, expiresIn });
  }

  async getTokens(userId: string, email: string, sessionId?: string) {
    const payload = { sub: userId, email, sid: sessionId };

    const [accessToken, refreshToken] = await Promise.all([
      this.signJwt(
        payload,
        this.configService.get<string>('JWT_ACCESS_SECRET'),
        this.configService.get<string>('JWT_ACCESS_TOKEN_EXPIRES_IN', '8h'),
      ),
      this.signJwt(
        payload,
        this.configService.get<string>('JWT_REFRESH_SECRET'),
        this.configService.get<string>('JWT_REFRESH_TOKEN_EXPIRES_IN', '90d'),
      ),
    ]);

    return { accessToken, refreshToken };
  }

  async requestPasswordReset(email: string) {
    // Find user
    const user = await this.usersService.findUserByEmail(email);
    if (!user) {
      throw new BadRequestException('User does not exist!');
    }

    const jwt = await this.signJwt(
      { sub: user.id, email },
      this.configService.get<string>('JWT_ACCESS_SECRET'),
      '2d',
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
    const user = await this.usersService.findUserByResetToken(token);

    if (!user) {
      throw new BadRequestException('User does not exist!');
    }

    try {
      await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new BadRequestException('Reset token is invalid or expired');
    }

    const hashedPassword = await this.hashData(password);

    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { password: hashedPassword, reset_token: null },
      });
      await this.deleteAllSessions(user.id, { tx });
      return updated;
    });

    return updatedUser;
  }

  async removeUser(userId: string) {
    const user = await this.usersService.findUserById(userId);

    if (!user) {
      throw new BadRequestException('User does not exist!');
    }

    try {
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
      const encryptedSecret = encryptDeviceSecret(secret);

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
            data: { secretKey: encryptedSecret },
          });
        } else {
          await tx.deviceKey.create({
            data: { userId, deviceId, secretKey: encryptedSecret },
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
    meta?: { deviceName?: string; ipAddress?: string },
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

      let secretPlain: string;
      try {
        secretPlain = decryptDeviceSecret(device.secretKey);
      } catch (decryptError) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Biometric decrypt device secret');
          scope.setExtras({ deviceId });
          Sentry.captureException(decryptError);
        });
        // A misconfigured/missing DEVICE_KEY_ENCRYPTION_KEY would make every
        // biometric login fail identically — surface that as a 5xx so it
        // pages ops instead of silently looking like millions of bad devices.
        if (decryptError instanceof DeviceKeyConfigError) {
          throw new InternalServerErrorException(
            'Device key decryption unavailable',
          );
        }
        throw new UnauthorizedException('Invalid device key');
      }

      const expected = crypto
        .createHmac(
          'sha256',
          new Uint8Array(Buffer.from(secretPlain, 'base64')),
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

      const token = await this.createSession(device.userId, device.user.email, {
        deviceName: meta?.deviceName,
        ipAddress: meta?.ipAddress,
      });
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

  // ── Scheduled cleanup ──────────────────────────────────────────────

  /** Daily at 03:00 UTC */
  @Cron('0 3 * * *', { timeZone: 'UTC' })
  async cleanupSessions() {
    if (this.configService.get<string>('RUN_CRONS')?.toLowerCase() !== 'true') {
      return;
    }

    try {
      const expired = await this.prisma.userSessions.deleteMany({
        where: { expires_at: { lt: new Date() } },
      });

      const orphaned = await this.prisma.userSessions.deleteMany({
        where: { user: { deleted_at: { not: null } } },
      });

      this.logger.log(
        `Session cleanup: removed ${expired.count} expired, ${orphaned.count} orphaned`,
      );
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Session cleanup cron');
        Sentry.captureException(error);
      });
    }
  }
}
