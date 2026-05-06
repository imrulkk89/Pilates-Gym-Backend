import { HttpService } from '@nestjs/axios';
import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/nestjs';
import { throwError } from 'rxjs';
import { ProveSourceService } from './provesource.service';
import { freezeTime } from 'test/utils/freeze-time';
import { mockConfigService, mockHttpService } from 'test/utils/mock-providers';

describe('ProveSourceService', () => {
  freezeTime();

  const buildConfig = (cfg: Record<string, string | undefined>) =>
    mockConfigService({
      get: jest.fn(
        (key: string, defaultValue?: string) => cfg[key] ?? defaultValue,
      ),
    });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('trackSignup', () => {
    it('returns without calling HttpService when USE_PROVESOURCE=false', async () => {
      const moduleRef = await Test.createTestingModule({
        providers: [
          ProveSourceService,
          buildConfig({
            USE_PROVESOURCE: 'false',
            CURRENT_ENV: 'production',
            PROVESOURCE_WEBHOOK_URL: 'https://example.com/hook',
          }),
          mockHttpService(),
        ],
      }).compile();

      const service = moduleRef.get(ProveSourceService);
      const httpService = moduleRef.get(HttpService);

      await service.trackSignup('user-1', { email: 'a@b.com' });

      expect(httpService.post).not.toHaveBeenCalled();
    });

    it('returns without calling HttpService when CURRENT_ENV is not production', async () => {
      const moduleRef = await Test.createTestingModule({
        providers: [
          ProveSourceService,
          buildConfig({
            USE_PROVESOURCE: 'true',
            CURRENT_ENV: 'staging',
            PROVESOURCE_WEBHOOK_URL: 'https://example.com/hook',
          }),
          mockHttpService(),
        ],
      }).compile();

      const service = moduleRef.get(ProveSourceService);
      const httpService = moduleRef.get(HttpService);

      await service.trackSignup('user-1', { email: 'a@b.com' });

      expect(httpService.post).not.toHaveBeenCalled();
    });

    it('returns without calling HttpService when PROVESOURCE_WEBHOOK_URL is missing', async () => {
      const moduleRef = await Test.createTestingModule({
        providers: [
          ProveSourceService,
          buildConfig({
            USE_PROVESOURCE: 'true',
            CURRENT_ENV: 'production',
          }),
          mockHttpService(),
        ],
      }).compile();

      const service = moduleRef.get(ProveSourceService);
      const httpService = moduleRef.get(HttpService);

      await service.trackSignup('user-1', { email: 'a@b.com' });

      expect(httpService.post).not.toHaveBeenCalled();
    });

    it('POSTs to the configured URL with Content-Type application/json when enabled in prod', async () => {
      const url = 'https://example.com/provesource';
      const payload = {
        email: 'u@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        timestamp: 1_728_835_200_000,
        productName: 'Unlimited Monthly',
      };

      const moduleRef = await Test.createTestingModule({
        providers: [
          ProveSourceService,
          buildConfig({
            USE_PROVESOURCE: 'true',
            CURRENT_ENV: 'production',
            PROVESOURCE_WEBHOOK_URL: url,
          }),
          mockHttpService(),
        ],
      }).compile();

      const service = moduleRef.get(ProveSourceService);
      const httpService = moduleRef.get(HttpService);

      await service.trackSignup('correlation-user-id', payload);

      expect(httpService.post).toHaveBeenCalledTimes(1);
      expect(httpService.post).toHaveBeenCalledWith(url, payload, {
        headers: { 'Content-Type': 'application/json' },
      });
    });

    it('swallows axios errors and reports to Sentry with userId in extras (no email)', async () => {
      const url = 'https://example.com/provesource';
      const payload = {
        email: 'pii-sensitive@example.com',
        firstName: 'Ada',
      };

      const setExtrasSpy = jest.fn();

      jest.spyOn(Sentry, 'withScope').mockImplementation((callback: any) => {
        callback({
          setTransactionName: jest.fn(),
          setExtras: setExtrasSpy,
        });
      });
      const captureExceptionSpy = jest
        .spyOn(Sentry, 'captureException')
        .mockImplementation(() => '' as unknown as string);

      const moduleRef = await Test.createTestingModule({
        providers: [
          ProveSourceService,
          buildConfig({
            USE_PROVESOURCE: 'true',
            CURRENT_ENV: 'production',
            PROVESOURCE_WEBHOOK_URL: url,
          }),
          mockHttpService({
            post: jest
              .fn()
              .mockReturnValue(
                throwError(
                  () => new Error('ProveSource webhook request failed'),
                ),
              ),
          }),
        ],
      }).compile();

      const service = moduleRef.get(ProveSourceService);

      await expect(
        service.trackSignup('user-under-test', payload),
      ).resolves.toBeUndefined();

      expect(setExtrasSpy).toHaveBeenCalledTimes(1);
      expect(setExtrasSpy.mock.calls[0][0]).toEqual({
        userId: 'user-under-test',
      });
      expect(captureExceptionSpy).toHaveBeenCalledTimes(1);
    });
  });
});
