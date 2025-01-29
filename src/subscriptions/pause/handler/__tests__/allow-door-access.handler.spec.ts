import { Test, TestingModule } from '@nestjs/testing';
import { PauseRepository } from '../../repository/pause.repository';
import { KisiService } from 'src/kisi/kisi.service';
import { PauseContext } from '../context/pause-context';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { AllowDoorAccessHandler } from '../allow-door-access.handler';

class TestableAllowDoorAccessHandler extends AllowDoorAccessHandler {
  async execute(context: PauseContext): Promise<PauseContext> {
    return super.execute(context);
  }

  async rollback(context: { userId: string }): Promise<void> {
    return super.rollback(context);
  }

  public cloneContext(context: PauseContext) {
    return super.cloneContext(context);
  }

  isActive(subscription: ChargebeeSubscription): boolean {
    return super.isActive(subscription);
  }
}

describe('RevokeDoorAccessHandler', () => {
  let handler: TestableAllowDoorAccessHandler;
  let pauseRepository: PauseRepository;
  let kisiService: KisiService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableAllowDoorAccessHandler,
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

    handler = module.get<TestableAllowDoorAccessHandler>(
      TestableAllowDoorAccessHandler,
    );
    pauseRepository = module.get<PauseRepository>(PauseRepository);
    kisiService = module.get<KisiService>(KisiService);
  });

  describe('execute', () => {
    it('should allow access if subscription is active', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_type: PauseType.INSTANT,
          resume_date: new Date().toISOString(),
        },
        subscriptionDetails: { user_id: 'user-1' } as any,
        chargebeeSubscription: {
          status: SubscriptionStatus.ACTIVE,
        } as ChargebeeSubscription,
      };

      (pauseRepository.getMemberKisiId as jest.Mock).mockResolvedValue(123);

      const result = await handler.execute(context);

      expect(result).toBe(context);
      expect(pauseRepository.getMemberKisiId).toHaveBeenCalledWith('user-1');
      expect(kisiService.updateUserAccess).toHaveBeenCalledWith(123, true);
    });
  });

  it('should NOT allow access if subscription is paused', async () => {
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
    expect(kisiService.updateUserAccess).not.toHaveBeenCalled();
  });

  describe('rollback', () => {
    it('should restrict access during rollback', async () => {
      const context = { userId: 'user-1' };

      (pauseRepository.getMemberKisiId as jest.Mock).mockResolvedValue(123);

      await handler.rollback(context);

      expect(pauseRepository.getMemberKisiId).toHaveBeenCalledWith('user-1');
      expect(kisiService.updateUserAccess).toHaveBeenCalledWith(123, false);
    });
  });

  describe('isPaused', () => {
    it('should return false if subscription is paused', () => {
      const cbSubscription = {
        status: SubscriptionStatus.PAUSED,
      } as ChargebeeSubscription;
      expect(handler.isActive(cbSubscription)).toBe(false);
    });

    it('should return true if subscription is not paused', () => {
      const cbSubscription = {
        status: SubscriptionStatus.ACTIVE,
      } as ChargebeeSubscription;
      expect(handler.isActive(cbSubscription)).toBe(true);
    });
  });
});
