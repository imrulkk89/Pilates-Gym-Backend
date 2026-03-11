import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { buildSubscription } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import { mockSubscriptionRepository } from 'test/utils/mock-providers';
import { BookGuard } from './book.guard';

describe('BookGuard', () => {
  let guard: BookGuard;
  let subscriptionRepository: jest.Mocked<SubscriptionRepositoryInterface>;

  freezeTime();

  const buildExecutionContext = (bookingDate: Date) => {
    const getRequest = jest.fn().mockReturnValue({
      user: { sub: 'user-1' },
      body: { date: bookingDate },
    });
    const switchToHttp = jest.fn().mockReturnValue({ getRequest });

    const context = {
      switchToHttp,
    } as unknown as ExecutionContext;

    return { context, switchToHttp, getRequest };
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [BookGuard, mockSubscriptionRepository()],
    }).compile();

    guard = module.get(BookGuard);
    subscriptionRepository = module.get(SUBSCRIPTION_REPOSITORY_INTERFACE);
  });

  it('returns true when booking date is outside pause period', async () => {
    subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
      buildSubscription({
        pause_date: new Date('2030-01-01T00:00:00.000Z'),
        resume_date: new Date('2030-01-05T00:00:00.000Z'),
      }),
    );
    const { context } = buildExecutionContext(
      new Date('2030-01-10T00:00:00.000Z'),
    );

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(subscriptionRepository.getSubscriptionByUserId).toHaveBeenCalledWith(
      'user-1',
    );
  });

  it('throws ForbiddenException when booking date is within pause period', async () => {
    subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
      buildSubscription({
        pause_date: new Date('2030-01-01T00:00:00.000Z'),
        resume_date: new Date('2030-01-05T00:00:00.000Z'),
      }),
    );
    const { context } = buildExecutionContext(
      new Date('2030-01-03T00:00:00.000Z'),
    );

    const canActivatePromise = guard.canActivate(context);
    await expect(canActivatePromise).rejects.toBeInstanceOf(ForbiddenException);
    await expect(canActivatePromise).rejects.toThrow(
      'You can not book a class during pause!',
    );
  });

  it('treats pause_date boundary as blocked (inclusive start)', async () => {
    const boundaryDate = new Date('2030-01-01T00:00:00.000Z');
    subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
      buildSubscription({
        pause_date: boundaryDate,
        resume_date: new Date('2030-01-05T00:00:00.000Z'),
      }),
    );
    const { context } = buildExecutionContext(boundaryDate);

    const canActivatePromise = guard.canActivate(context);
    await expect(canActivatePromise).rejects.toBeInstanceOf(ForbiddenException);
    await expect(canActivatePromise).rejects.toThrow(
      'You can not book a class during pause!',
    );
  });

  it('treats resume_date boundary as blocked (inclusive end)', async () => {
    const boundaryDate = new Date('2030-01-05T00:00:00.000Z');
    subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
      buildSubscription({
        pause_date: new Date('2030-01-01T00:00:00.000Z'),
        resume_date: boundaryDate,
      }),
    );
    const { context } = buildExecutionContext(boundaryDate);

    const canActivatePromise = guard.canActivate(context);
    await expect(canActivatePromise).rejects.toBeInstanceOf(ForbiddenException);
    await expect(canActivatePromise).rejects.toThrow(
      'You can not book a class during pause!',
    );
  });

  it('builds execution context using switchToHttp().getRequest()', async () => {
    subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
      buildSubscription({
        pause_date: new Date('2030-01-01T00:00:00.000Z'),
        resume_date: new Date('2030-01-05T00:00:00.000Z'),
      }),
    );
    const { context, switchToHttp, getRequest } = buildExecutionContext(
      new Date('2030-01-10T00:00:00.000Z'),
    );

    await guard.canActivate(context);

    expect(switchToHttp).toHaveBeenCalled();
    expect(getRequest).toHaveBeenCalled();
  });
});
