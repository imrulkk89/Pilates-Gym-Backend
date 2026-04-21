import { AuthController } from './auth.controller';
import { freezeTime } from 'test/utils/freeze-time';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    register: jest.Mock;
    login: jest.Mock;
    logout: jest.Mock;
    refreshTokens: jest.Mock;
    deleteAllSessions: jest.Mock;
    removeUser: jest.Mock;
    verifyBiometricChallenge: jest.Mock;
    checkEmail: jest.Mock;
    checkInviteCode: jest.Mock;
    requestPasswordReset: jest.Mock;
    resetPassword: jest.Mock;
    registerDevice: jest.Mock;
    createBiometricChallenge: jest.Mock;
    revokeDevice: jest.Mock;
  };

  freezeTime();

  beforeEach(() => {
    authService = {
      register: jest.fn(),
      login: jest.fn(),
      logout: jest.fn(),
      refreshTokens: jest.fn(),
      deleteAllSessions: jest.fn(),
      removeUser: jest.fn(),
      verifyBiometricChallenge: jest.fn(),
      checkEmail: jest.fn(),
      checkInviteCode: jest.fn(),
      requestPasswordReset: jest.fn(),
      resetPassword: jest.fn(),
      registerDevice: jest.fn(),
      createBiometricChallenge: jest.fn(),
      revokeDevice: jest.fn(),
    };

    controller = new AuthController(authService as any);
  });

  describe('logout', () => {
    it('passes sid and userId from req.user to service.logout', async () => {
      const req = { user: { sub: 'user-1', sid: 'session-1' } } as any;
      authService.logout.mockResolvedValue({ message: 'Logout successful' });

      await controller.logout(req);

      expect(authService.logout).toHaveBeenCalledWith('session-1', 'user-1');
    });

    it('passes undefined sid for legacy tokens without sid', async () => {
      const req = { user: { sub: 'user-1' } } as any;
      authService.logout.mockResolvedValue({ message: 'Logout successful' });

      await controller.logout(req);

      expect(authService.logout).toHaveBeenCalledWith(undefined, 'user-1');
    });
  });

  describe('logoutAll', () => {
    it('delegates to deleteAllSessions with userId', async () => {
      const req = { user: { sub: 'user-1' } } as any;
      authService.deleteAllSessions.mockResolvedValue(undefined);

      const result = await controller.logoutAll(req);

      expect(authService.deleteAllSessions).toHaveBeenCalledWith('user-1');
      expect(result).toEqual({ message: 'All sessions logged out' });
    });
  });

  describe('refreshTokens', () => {
    it('passes userId, sessionId, and refreshToken to service', () => {
      const req = {
        user: { sub: 'user-1', sid: 'session-1', refreshToken: 'rt-jwt' },
      } as any;

      controller.refreshTokens(req);

      expect(authService.refreshTokens).toHaveBeenCalledWith(
        'user-1',
        'session-1',
        'rt-jwt',
      );
    });

    it('passes undefined sid for legacy tokens', () => {
      const req = {
        user: { sub: 'user-1', refreshToken: 'rt-jwt' },
      } as any;

      controller.refreshTokens(req);

      expect(authService.refreshTokens).toHaveBeenCalledWith(
        'user-1',
        undefined,
        'rt-jwt',
      );
    });
  });

  describe('login', () => {
    it('extracts IP and deviceName, passes meta to service', async () => {
      const req = { ip: '10.0.0.1', headers: {} } as any;
      const data = {
        email: 'test@example.com',
        password: 'Password1!',
        deviceName: 'iPhone 15',
      };

      await controller.login(req, data as any);

      expect(authService.login).toHaveBeenCalledWith(data, {
        deviceName: 'iPhone 15',
        ipAddress: '10.0.0.1',
      });
    });

    it('falls back to x-forwarded-for when req.ip is empty', async () => {
      const req = {
        ip: '',
        headers: { 'x-forwarded-for': '203.0.113.50' },
      } as any;
      const data = { email: 'test@example.com', password: 'Password1!' };

      await controller.login(req, data as any);

      expect(authService.login).toHaveBeenCalledWith(data, {
        deviceName: undefined,
        ipAddress: '203.0.113.50',
      });
    });
  });

  describe('register', () => {
    it('extracts IP and deviceName, passes meta to service', async () => {
      const req = { ip: '10.0.0.1', headers: {} } as any;
      const dto = {
        deviceName: 'Chrome on Mac',
        first_name: 'Test',
        email: 'test@example.com',
        password: 'Password1!',
      } as any;

      await controller.register(req, dto);

      expect(authService.register).toHaveBeenCalledWith(dto, {
        deviceName: 'Chrome on Mac',
        ipAddress: '10.0.0.1',
      });
    });
  });

  describe('biometricVerify', () => {
    it('passes device metadata from request to service', async () => {
      const req = { ip: '10.0.0.1', headers: {} } as any;
      const dto = {
        challengeId: 'challenge-1',
        signature: 'sig',
        deviceId: 'device-1',
        deviceName: 'iPhone 15',
      } as any;

      await controller.biometricVerify(req, dto);

      expect(authService.verifyBiometricChallenge).toHaveBeenCalledWith(
        'challenge-1',
        'sig',
        'device-1',
        { deviceName: 'iPhone 15', ipAddress: '10.0.0.1' },
      );
    });
  });
});
