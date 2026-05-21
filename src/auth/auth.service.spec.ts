import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, PrismaClient, PriceType } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { UsersService } from 'src/users/users.service';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { ProveSourceService } from 'src/provesource/provesource.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SegmentEventNames } from 'src/segment/common/events';
import { buildUser, buildUserSession } from 'test/factories';
import {
  mockPrismaService,
  mockConfigService,
  mockSocketlabsService,
  mockAnalyticsService,
  mockActivityService,
} from 'test/utils/mock-providers';
import { freezeTime } from 'test/utils/freeze-time';

jest.mock('argon2', () => ({
  hash: jest.fn().mockResolvedValue('$argon2id$hashed'),
  verify: jest.fn().mockResolvedValue(true),
}));

jest.mock('src/segment/common/metrics', () => ({
  getIdentifyMetrics: jest.fn().mockResolvedValue({}),
}));

describe('AuthService', () => {
  let service: AuthService;
  let prismaService: DeepMockProxy<PrismaClient>;
  let jwtService: { signAsync: jest.Mock; verifyAsync: jest.Mock };
  let usersService: {
    findUserByEmail: jest.Mock;
    findUserById: jest.Mock;
    findUserByResetToken: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
    removeUser: jest.Mock;
    acceptLegalDocument: jest.Mock;
    findUserByInviteCode: jest.Mock;
  };
  let subscriptionService: { findByUserId: jest.Mock };
  let analyticsService: { track: jest.Mock; identify: jest.Mock };

  freezeTime();

  beforeEach(async () => {
    jest.clearAllMocks();

    const argon2Verify = argon2.verify as jest.Mock;
    argon2Verify.mockReset();
    argon2Verify.mockResolvedValue(true);

    const argon2Hash = argon2.hash as jest.Mock;
    argon2Hash.mockReset();
    argon2Hash.mockResolvedValue('$argon2id$hashed');

    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-jwt-token'),
      verifyAsync: jest.fn().mockResolvedValue(true),
    };

    const configGet = jest.fn((key: string, defaultValue?: string) => {
      switch (key) {
        case 'JWT_ACCESS_SECRET':
        case 'JWT_REFRESH_SECRET':
          return 'test-secret';
        case 'JWT_ACCESS_TOKEN_EXPIRES_IN':
          return '8h';
        case 'JWT_REFRESH_TOKEN_EXPIRES_IN':
          return '90d';
        default:
          return defaultValue ?? 'test-secret';
      }
    });

    usersService = {
      findUserByEmail: jest.fn(),
      findUserById: jest.fn(),
      findUserByResetToken: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      removeUser: jest.fn(),
      acceptLegalDocument: jest.fn(),
      findUserByInviteCode: jest.fn(),
    };

    subscriptionService = {
      findByUserId: jest.fn().mockResolvedValue({
        subscription_items: [],
        studio: { name: 'Test Studio', capacity_settings: {} },
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        mockPrismaService(),
        mockConfigService({
          get: configGet,
        }),
        mockSocketlabsService(),
        mockAnalyticsService(),
        mockActivityService(),
        { provide: ProveSourceService, useValue: { trackSignup: jest.fn() } },
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
        { provide: SubscriptionsService, useValue: subscriptionService },
      ],
    }).compile();

    service = module.get(AuthService);
    prismaService = module.get(PrismaService);
    analyticsService = module.get(AnalyticsService);
  });

  describe('createSession', () => {
    it('generates a session row and returns tokens', async () => {
      prismaService.userSessions.count.mockResolvedValue(0);
      prismaService.userSessions.create.mockResolvedValue(
        buildUserSession() as any,
      );

      const result = await service.createSession('user-1', 'test@example.com');

      expect(result).toEqual({
        accessToken: 'signed-jwt-token',
        refreshToken: 'signed-jwt-token',
      });
      expect(prismaService.userSessions.create).toHaveBeenCalledTimes(1);

      const createCall = prismaService.userSessions.create.mock.calls[0][0];
      expect(createCall.data.user_id).toBe('user-1');
      expect(createCall.data.refresh_token).toBe('$argon2id$hashed');
    });

    it('stores deviceName and ipAddress when provided', async () => {
      prismaService.userSessions.count.mockResolvedValue(0);
      prismaService.userSessions.create.mockResolvedValue(
        buildUserSession() as any,
      );

      await service.createSession('user-1', 'test@example.com', {
        deviceName: 'iPhone 15',
        ipAddress: '1.2.3.4',
      });

      const createCall = prismaService.userSessions.create.mock.calls[0][0];
      expect(createCall.data.device_name).toBe('iPhone 15');
      expect(createCall.data.ip_address).toBe('1.2.3.4');
    });

    it('derives session expiry from JWT_REFRESH_TOKEN_EXPIRES_IN day values', async () => {
      prismaService.userSessions.count.mockResolvedValue(0);
      prismaService.userSessions.create.mockResolvedValue(
        buildUserSession() as any,
      );

      const configGet = (service as any).configService.get as jest.Mock;
      configGet.mockImplementation((key: string, defaultValue?: string) => {
        if (key === 'JWT_REFRESH_TOKEN_EXPIRES_IN') {
          return '14d';
        }

        switch (key) {
          case 'JWT_ACCESS_SECRET':
          case 'JWT_REFRESH_SECRET':
            return 'test-secret';
          case 'JWT_ACCESS_TOKEN_EXPIRES_IN':
            return '8h';
          default:
            return defaultValue ?? 'test-secret';
        }
      });

      await service.createSession('user-1', 'test@example.com');

      const createCall = prismaService.userSessions.create.mock.calls[0][0];
      expect(createCall.data.expires_at).toEqual(
        new Date('2030-01-15T00:00:00.000Z'),
      );
    });

    it('evicts the least-recently-active session at the cap', async () => {
      prismaService.userSessions.count.mockResolvedValue(25);
      prismaService.userSessions.findFirst.mockResolvedValue(
        buildUserSession({ id: 'oldest-session' }) as any,
      );
      prismaService.userSessions.delete.mockResolvedValue(
        buildUserSession() as any,
      );
      prismaService.userSessions.create.mockResolvedValue(
        buildUserSession() as any,
      );

      await service.createSession('user-1', 'test@example.com');

      expect(prismaService.userSessions.delete).toHaveBeenCalledWith({
        where: { id: 'oldest-session' },
      });
      expect(prismaService.userSessions.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('refreshTokens', () => {
    it('rotates token when current hash matches (happy path with sid)', async () => {
      const session = {
        ...buildUserSession({ id: 'session-1', user_id: 'user-1' } as any),
        user: { email: 'test@example.com' },
      };
      prismaService.userSessions.findFirst.mockResolvedValue(session as any);
      prismaService.userSessions.findUnique.mockResolvedValue(session as any);
      prismaService.userSessions.update.mockResolvedValue(session as any);
      (argon2.verify as jest.Mock).mockResolvedValueOnce(true);

      const result = await service.refreshTokens(
        'user-1',
        'session-1',
        'raw-refresh-token',
      );

      expect(result).toEqual({
        accessToken: 'signed-jwt-token',
        refreshToken: 'signed-jwt-token',
      });
      expect(prismaService.userSessions.update).toHaveBeenCalledTimes(1);
    });

    it('accepts previous token within 60s grace period without rotating', async () => {
      const session = {
        ...buildUserSession({
          id: 'session-1',
          user_id: 'user-1',
          previous_refresh_token: '$argon2id$old-hash',
          token_rotated_at: new Date(Date.now() - 30_000),
        } as any),
        user: { email: 'test@example.com' },
      };
      prismaService.userSessions.findFirst.mockResolvedValue(session as any);
      prismaService.userSessions.findUnique.mockResolvedValue(session as any);
      (argon2.verify as jest.Mock)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      const result = await service.refreshTokens(
        'user-1',
        'session-1',
        'old-refresh-token',
      );

      expect(result.accessToken).toBe('signed-jwt-token');
      expect(result.refreshToken).toBe('old-refresh-token');
      expect(prismaService.userSessions.update).not.toHaveBeenCalled();
    });

    it('revokes session on token reuse outside grace period', async () => {
      const session = {
        ...buildUserSession({
          id: 'session-1',
          user_id: 'user-1',
          previous_refresh_token: '$argon2id$old-hash',
          token_rotated_at: new Date(Date.now() - 120_000),
        } as any),
        user: { email: 'test@example.com' },
      };
      prismaService.userSessions.findFirst.mockResolvedValue(session as any);
      prismaService.userSessions.delete.mockResolvedValue(session as any);
      (argon2.verify as jest.Mock).mockResolvedValueOnce(false);

      await expect(
        service.refreshTokens('user-1', 'session-1', 'stolen-token'),
      ).rejects.toThrow(ForbiddenException);

      expect(prismaService.userSessions.delete).toHaveBeenCalledWith({
        where: { id: 'session-1', user_id: 'user-1' },
      });
    });

    it('throws when session not found', async () => {
      prismaService.userSessions.findFirst.mockResolvedValue(null);

      await expect(
        service.refreshTokens('user-1', 'nonexistent', 'any-token'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('falls back to scanning all sessions when sid is undefined (legacy)', async () => {
      const session = {
        ...buildUserSession({
          id: 'migrated-session',
          user_id: 'user-1',
        } as any),
        user: { email: 'test@example.com' },
      };
      prismaService.userSessions.findMany.mockResolvedValue([session as any]);
      prismaService.userSessions.findUnique.mockResolvedValue(session as any);
      prismaService.userSessions.update.mockResolvedValue(session as any);
      (argon2.verify as jest.Mock).mockResolvedValueOnce(true);

      const result = await service.refreshTokens(
        'user-1',
        undefined,
        'legacy-token',
      );

      expect(result.accessToken).toBe('signed-jwt-token');
    });

    it('throws when legacy scan finds no matching session', async () => {
      prismaService.userSessions.findMany.mockResolvedValue([]);

      await expect(
        service.refreshTokens('user-1', undefined, 'bad-token'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects an expired session (sid path)', async () => {
      prismaService.userSessions.findFirst.mockResolvedValue(null);

      await expect(
        service.refreshTokens('user-1', 'expired-session', 'any-token'),
      ).rejects.toThrow(ForbiddenException);

      expect(prismaService.userSessions.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            expires_at: { gt: expect.any(Date) },
          }),
        }),
      );
    });

    it('rejects expired sessions in legacy scan', async () => {
      prismaService.userSessions.findMany.mockResolvedValue([]);

      await expect(
        service.refreshTokens('user-1', undefined, 'any-token'),
      ).rejects.toThrow(ForbiddenException);

      expect(prismaService.userSessions.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            expires_at: { gt: expect.any(Date) },
          }),
        }),
      );
    });
  });

  describe('rotateSessionToken', () => {
    it('throws ForbiddenException when session does not exist', async () => {
      prismaService.userSessions.findUnique.mockResolvedValue(null);

      await expect(
        service.rotateSessionToken('nonexistent-session', 'new-token'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('login', () => {
    it('creates a session and returns tokens with subscription', async () => {
      const user = buildUser();
      usersService.findUserByEmail.mockResolvedValue(user);
      (argon2.verify as jest.Mock).mockResolvedValueOnce(true);
      prismaService.userSessions.count.mockResolvedValue(0);
      prismaService.userSessions.create.mockResolvedValue(
        buildUserSession() as any,
      );

      const result = await service.login(
        { email: 'test@example.com', password: 'Password1!' },
        { deviceName: 'iPhone', ipAddress: '1.2.3.4' },
      );

      expect(result.accessToken).toBe('signed-jwt-token');
      expect(result.subscription).toBeDefined();
    });

    it('throws when user not found', async () => {
      usersService.findUserByEmail.mockResolvedValue(null);

      await expect(
        service.login({ email: 'no@user.com', password: 'pass' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws when password is incorrect', async () => {
      usersService.findUserByEmail.mockResolvedValue(buildUser());
      (argon2.verify as jest.Mock).mockResolvedValueOnce(false);

      await expect(
        service.login({ email: 'test@example.com', password: 'wrong' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('deleteSession', () => {
    it('deletes the session row', async () => {
      prismaService.userSessions.delete.mockResolvedValue({} as any);

      await service.deleteSession('session-1', 'user-1');

      expect(prismaService.userSessions.delete).toHaveBeenCalledWith({
        where: { id: 'session-1', user_id: 'user-1' },
      });
    });

    it('no-ops when row is already gone (Prisma P2025)', async () => {
      const notFound = new Prisma.PrismaClientKnownRequestError(
        'Record to delete does not exist.',
        { code: 'P2025', clientVersion: 'test' },
      );
      prismaService.userSessions.delete.mockRejectedValue(notFound);

      await expect(
        service.deleteSession('session-1', 'user-1'),
      ).resolves.toBeUndefined();
    });

    it('rethrows non-not-found Prisma errors', async () => {
      const other = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint',
        {
          code: 'P2002',
          clientVersion: 'test',
        },
      );
      prismaService.userSessions.delete.mockRejectedValue(other);

      await expect(service.deleteSession('session-1', 'user-1')).rejects.toBe(
        other,
      );
    });
  });

  describe('logout', () => {
    it('deletes specific session when sid is provided', async () => {
      prismaService.userSessions.delete.mockResolvedValue({} as any);

      const result = await service.logout('user-1', 'session-1');

      expect(prismaService.userSessions.delete).toHaveBeenCalledWith({
        where: { id: 'session-1', user_id: 'user-1' },
      });
      expect(result).toEqual({ message: 'Logout successful' });
    });

    it('returns success when session row is already gone (Prisma P2025)', async () => {
      const notFound = new Prisma.PrismaClientKnownRequestError(
        'Record to delete does not exist.',
        { code: 'P2025', clientVersion: 'test' },
      );
      prismaService.userSessions.delete.mockRejectedValue(notFound);

      const result = await service.logout('user-1', 'session-1');

      expect(result).toEqual({ message: 'Logout successful' });
    });

    it('deletes all sessions when sid is undefined (legacy fallback)', async () => {
      prismaService.userSessions.deleteMany.mockResolvedValue({ count: 3 });

      const result = await service.logout('user-1');

      expect(prismaService.userSessions.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
      });
      expect(result).toEqual({ message: 'Logout successful' });
    });
  });

  describe('deleteAllSessions', () => {
    it('deletes all sessions for a user', async () => {
      prismaService.userSessions.deleteMany.mockResolvedValue({ count: 5 });

      await service.deleteAllSessions('user-1');

      expect(prismaService.userSessions.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
      });
    });
  });

  describe('resetPassword', () => {
    it('updates password, deletes sessions, and returns the updated user', async () => {
      const user = buildUser();
      usersService.findUserByResetToken.mockResolvedValue(user);
      jwtService.verifyAsync.mockResolvedValue(true);

      const updatedUser = { ...user, reset_token: null };
      const mockTx = {
        user: { update: jest.fn().mockResolvedValue(updatedUser) },
        userSessions: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      };
      prismaService.$transaction.mockImplementation(async (fn: any) =>
        fn(mockTx),
      );

      const result = await service.resetPassword({
        token: 'valid-jwt',
        password: 'NewPassword1!',
      });

      expect(mockTx.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { password: '$argon2id$hashed', reset_token: null },
      });
      expect(mockTx.userSessions.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
      });
      expect(result).toEqual(updatedUser);
    });

    it('throws when user not found', async () => {
      usersService.findUserByResetToken.mockResolvedValue(null);

      await expect(
        service.resetPassword({ token: 'bad', password: 'Pw1!' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws when reset token is invalid or expired', async () => {
      const user = buildUser();
      usersService.findUserByResetToken.mockResolvedValue(user);
      jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));

      await expect(
        service.resetPassword({ token: 'expired-jwt', password: 'Pw1!' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('removeUser', () => {
    it('delegates to usersService.removeUser without a transaction wrapper', async () => {
      const user = buildUser();
      usersService.findUserById.mockResolvedValue(user);
      usersService.removeUser.mockResolvedValue({
        ...user,
        deleted_at: new Date(),
        subscription: {
          studio_id: 'studio-1',
          studio: { name: 'Test' },
          chargebee: { name: 'Plan' },
          billing_period: 'monthly',
          all_access: null,
          created_at: new Date(),
          start_date: new Date(),
        },
        country: { name: 'AU', country_code: 'AU' },
      });

      const result = await service.removeUser('user-1');

      expect(prismaService.$transaction).not.toHaveBeenCalled();
      expect(usersService.removeUser).toHaveBeenCalledWith('user-1');
      expect(result).toEqual({
        message: 'User account deleted successfully!',
      });
    });

    it('throws when user not found', async () => {
      usersService.findUserById.mockResolvedValue(null);

      await expect(service.removeUser('bad-id')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('cleanupSessions', () => {
    it('skips when RUN_CRONS is not true', async () => {
      const configGet = jest.fn().mockReturnValue('false');
      (service as any).configService = { get: configGet };

      await service.cleanupSessions();

      expect(prismaService.userSessions.deleteMany).not.toHaveBeenCalled();
    });

    it('deletes expired and orphaned sessions when RUN_CRONS is true', async () => {
      const configGet = jest.fn().mockReturnValue('true');
      (service as any).configService = { get: configGet };
      prismaService.userSessions.deleteMany
        .mockResolvedValueOnce({ count: 3 })
        .mockResolvedValueOnce({ count: 1 });

      await service.cleanupSessions();

      expect(prismaService.userSessions.deleteMany).toHaveBeenCalledTimes(2);
      expect(prismaService.userSessions.deleteMany).toHaveBeenCalledWith({
        where: { expires_at: { lt: expect.any(Date) } },
      });
      expect(prismaService.userSessions.deleteMany).toHaveBeenCalledWith({
        where: { user: { deleted_at: { not: null } } },
      });
    });
  });

  describe('getTokens', () => {
    it('embeds sid claim in both tokens', async () => {
      await service.getTokens('user-1', 'test@example.com', 'session-1');

      expect(jwtService.signAsync).toHaveBeenCalledTimes(2);
      const [accessPayload] = jwtService.signAsync.mock.calls[0];
      const [refreshPayload] = jwtService.signAsync.mock.calls[1];
      expect(accessPayload.sid).toBe('session-1');
      expect(refreshPayload.sid).toBe('session-1');
    });
  });

  describe('register', () => {
    it('invokes ProveSourceService.trackSignup with the expected payload', async () => {
      const proveSourceService = (service as any).proveSourceService as {
        trackSignup: jest.Mock;
      };

      const createdAt = new Date('2030-01-01T00:00:00.000Z');
      const newUser = {
        ...buildUser({
          id: 'user-1',
          email: 'newbie@example.com',
          first_name: 'New',
          last_name: 'Bie',
          created_at: createdAt,
        }),
        country: { name: 'Australia', country_code: 'AU' },
        subscription: { studio: { name: 'Test Studio' }, initial_status: null },
        inviter: null,
      };
      usersService.create.mockResolvedValue(newUser);

      subscriptionService.findByUserId.mockResolvedValue({
        subscription_items: [
          {
            type: PriceType.PLAN,
            price: {
              price_id: 'price-1',
              currency: 'AUD',
              price: 9900,
              chargebee: { name: 'Lifestyle Plan' },
            },
          },
        ],
        studio: { name: 'Test Studio', capacity_settings: {} },
        studio_id: 'studio-1',
        billing_period: 'monthly',
        all_access: null,
        created_at: createdAt,
        start_date: createdAt,
        end_date: null,
        status: 'pending',
        user: {
          id: 'user-1',
          country: { name: 'Australia', country_code: 'AU' },
        },
      });

      prismaService.userSessions.count.mockResolvedValue(0);
      prismaService.userSessions.create.mockResolvedValue(
        buildUserSession() as any,
      );

      // sendWelcomeEmail isn't on the shared SocketLabs mock; stub it inline so
      // register() can finish without throwing into the outer Sentry catch.
      (service as any).socketlabsService.sendWelcomeEmail = jest
        .fn()
        .mockResolvedValue(undefined);

      await service.register({
        email: 'newbie@example.com',
        password: 'Password1!',
        first_name: 'New',
        last_name: 'Bie',
      } as any);

      expect(proveSourceService.trackSignup).toHaveBeenCalledTimes(1);
      expect(proveSourceService.trackSignup).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({
          email: 'newbie@example.com',
          firstName: 'New',
          lastName: 'Bie',
          timestamp: createdAt.getTime(),
          productName: 'Lifestyle Plan',
        }),
      );
    });

    it('includes postcode and signup IP in Order Completed CAPI payload for active signup', async () => {
      const createdAt = new Date('2030-01-01T00:00:00.000Z');
      const newUser = {
        ...buildUser({
          id: 'user-1',
          email: 'newbie@example.com',
          first_name: 'New',
          last_name: 'Bie',
          postcode: '2000',
          created_at: createdAt,
        }),
        country: { name: 'Australia', country_code: 'AU' },
        subscription: { studio: { name: 'Test Studio' }, initial_status: null },
        inviter: null,
      };
      usersService.create.mockResolvedValue(newUser);

      subscriptionService.findByUserId.mockResolvedValue({
        subscription_items: [
          {
            type: PriceType.PLAN,
            price: {
              price_id: 'price-1',
              currency: 'AUD',
              price: 9900,
              chargebee: { name: 'Lifestyle Plan' },
            },
          },
        ],
        studio: { name: 'Test Studio', capacity_settings: {} },
        studio_id: 'studio-1',
        billing_period: 'monthly',
        all_access: null,
        created_at: createdAt,
        start_date: createdAt,
        end_date: null,
        status: 'active',
        user: {
          id: 'user-1',
          country: { name: 'Australia', country_code: 'AU' },
        },
      });

      prismaService.userSessions.count.mockResolvedValue(0);
      prismaService.userSessions.create.mockResolvedValue(
        buildUserSession() as any,
      );

      (service as any).socketlabsService.sendWelcomeEmail = jest
        .fn()
        .mockResolvedValue(undefined);

      await service.register(
        {
          email: 'newbie@example.com',
          password: 'Password1!',
          first_name: 'New',
          last_name: 'Bie',
        } as any,
        { ipAddress: '203.0.113.42' },
      );

      const orderCompletedCall = analyticsService.track.mock.calls.find(
        ([eventName]) => eventName === SegmentEventNames.ORDER_COMPLETED,
      );
      expect(orderCompletedCall).toBeDefined();
      const [, , payload] = orderCompletedCall!;
      expect(payload.user_data).toEqual(
        expect.objectContaining({
          postcode: '2000',
          signup_ip_address: '203.0.113.42',
        }),
      );
    });
  });
});
