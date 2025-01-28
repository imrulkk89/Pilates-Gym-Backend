import { Test, TestingModule } from '@nestjs/testing';
import { RevokeDoorAccessHandler } from '../revoke-door-access.handler';
import { PauseRepository } from '../../repository/pause.repository';
import { KisiService } from 'src/kisi/kisi.service';
import { PauseContext } from '../context/pause-context';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';

class TestableRevokeDoorAccessHandler extends RevokeDoorAccessHandler {
  async execute(context: PauseContext): Promise<PauseContext> {
    return super.execute(context);
  }

  async rollback(context: { userId: string }): Promise<void> {
    return super.rollback(context);
  }

  isPaused(subscription: ChargebeeSubscription): boolean {
    return super.isPaused(subscription);
  }
}

describe('RevokeDoorAccessHandler', () => {
  let handler: TestableRevokeDoorAccessHandler;
  let pauseRepository: PauseRepository;
  let kisiService: KisiService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableRevokeDoorAccessHandler,
        {
          provide: PauseRepository,
          useValue: {
            getMemberKisiId: jest.fn(),
          },
        },
        {
          provide: KisiService,
          useValue: {
            updateUserAccess: jest.fn(),
          },
        },
      ],
    }).compile();

    handler = module.get<TestableRevokeDoorAccessHandler>(
      TestableRevokeDoorAccessHandler,
    );
    pauseRepository = module.get<PauseRepository>(PauseRepository);
    kisiService = module.get<KisiService>(KisiService);
  });

  describe('execute', () => {
    it('should not revoke access if pause type is scheduled', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_type: PauseType.SCHEDULED,
          resume_date: new Date().toISOString(),
        },
        subscriptionDetails: { user_id: 'user-1' } as any,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      const result = await handler.execute(context);

      expect(result).toBe(context);
      expect(pauseRepository.getMemberKisiId).not.toHaveBeenCalled();
      expect(kisiService.updateUserAccess).not.toHaveBeenCalled();
    });

    it('should revoke access if subscription is paused', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_type: PauseType.INSTANT,
          resume_date: new Date().toISOString(),
        },
        subscriptionDetails: { user_id: 'user-1' } as any,
        chargebeeSubscription: {
          status: SubscriptionStatus.PAUSED,
        } as ChargebeeSubscription,
      };

      (pauseRepository.getMemberKisiId as jest.Mock).mockResolvedValue(123);

      const result = await handler.execute(context);

      expect(result).toBe(context);
      expect(pauseRepository.getMemberKisiId).toHaveBeenCalledWith('user-1');
      expect(kisiService.updateUserAccess).toHaveBeenCalledWith(123, false);
    });
  });

  describe('rollback', () => {
    it('should restore access during rollback', async () => {
      const context = { userId: 'user-1' };

      (pauseRepository.getMemberKisiId as jest.Mock).mockResolvedValue(123);

      await handler.rollback(context);

      expect(pauseRepository.getMemberKisiId).toHaveBeenCalledWith('user-1');
      expect(kisiService.updateUserAccess).toHaveBeenCalledWith(123, true);
    });
  });

  describe('isPaused', () => {
    it('should return true if subscription is paused', () => {
      const cbSubscription = {
        status: SubscriptionStatus.PAUSED,
      } as ChargebeeSubscription;
      expect(handler.isPaused(cbSubscription)).toBe(true);
    });

    it('should return false if subscription is not paused', () => {
      const cbSubscription = {
        status: SubscriptionStatus.ACTIVE,
      } as ChargebeeSubscription;
      expect(handler.isPaused(cbSubscription)).toBe(false);
    });
  });
});
