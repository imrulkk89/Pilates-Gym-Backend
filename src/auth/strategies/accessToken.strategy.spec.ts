import { UnauthorizedException } from '@nestjs/common';
import { AccessTokenStrategy } from './accessToken.strategy';
import { freezeTime } from 'test/utils/freeze-time';

describe('AccessTokenStrategy', () => {
  let strategy: AccessTokenStrategy;
  let usersService: { findUserById: jest.Mock };
  let prisma: { userSessions: { findFirst: jest.Mock } };

  freezeTime();

  beforeEach(() => {
    usersService = { findUserById: jest.fn() };
    prisma = { userSessions: { findFirst: jest.fn() } };

    const configService = {
      get: jest.fn().mockReturnValue('test-secret'),
    };

    strategy = new AccessTokenStrategy(
      configService as any,
      usersService as any,
      prisma as any,
    );
  });

  describe('validate', () => {
    it('returns payload when user exists and session is valid', async () => {
      usersService.findUserById.mockResolvedValue({ id: 'user-1' });
      prisma.userSessions.findFirst.mockResolvedValue({ id: 'session-1' });

      const payload = { sub: 'user-1', email: 'a@b.com', sid: 'session-1' };

      await expect(strategy.validate(payload)).resolves.toEqual(payload);
      expect(prisma.userSessions.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'session-1',
          user_id: 'user-1',
          expires_at: { gt: expect.any(Date) },
        },
        select: { id: true },
      });
    });

    it('throws UnauthorizedException when user does not exist', async () => {
      usersService.findUserById.mockResolvedValue(null);

      await expect(
        strategy.validate({ sub: 'ghost', email: 'a@b.com', sid: 'session-1' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.userSessions.findFirst).not.toHaveBeenCalled();
    });

    it('throws UnauthorizedException when session has been revoked', async () => {
      usersService.findUserById.mockResolvedValue({ id: 'user-1' });
      prisma.userSessions.findFirst.mockResolvedValue(null);

      await expect(
        strategy.validate({ sub: 'user-1', email: 'a@b.com', sid: 'revoked-session' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when session is expired', async () => {
      usersService.findUserById.mockResolvedValue({ id: 'user-1' });
      prisma.userSessions.findFirst.mockResolvedValue(null);

      await expect(
        strategy.validate({ sub: 'user-1', email: 'a@b.com', sid: 'expired-session' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws UnauthorizedException when sid belongs to a different user', async () => {
      usersService.findUserById.mockResolvedValue({ id: 'user-1' });
      prisma.userSessions.findFirst.mockResolvedValue(null);

      await expect(
        strategy.validate({ sub: 'user-1', email: 'a@b.com', sid: 'other-users-session' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('skips session check for legacy tokens without sid', async () => {
      usersService.findUserById.mockResolvedValue({ id: 'user-1' });

      const payload = { sub: 'user-1', email: 'a@b.com' };

      await expect(strategy.validate(payload)).resolves.toEqual(payload);
      expect(prisma.userSessions.findFirst).not.toHaveBeenCalled();
    });
  });
});
