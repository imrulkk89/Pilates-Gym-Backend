import { Test, TestingModule } from '@nestjs/testing';
import { PauseRepository } from '../../repository/pause.repository';
import { ScheduledPauseUpdateSubscriptionHandler } from '../schedule-pause-update-subscription.handler';

class TestableScheduledPauseUpdateSubscriptionHandler extends ScheduledPauseUpdateSubscriptionHandler {
  calculateNewCreditEndDate(): undefined {
    return super.calculateNewCreditEndDate();
  }
}

describe('ScheduledPauseUpdateSubscriptionHandler', () => {
  let handler: TestableScheduledPauseUpdateSubscriptionHandler;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableScheduledPauseUpdateSubscriptionHandler,
        {
          provide: PauseRepository,
          useValue: {},
        },
      ],
    }).compile();

    handler = module.get<TestableScheduledPauseUpdateSubscriptionHandler>(
      TestableScheduledPauseUpdateSubscriptionHandler,
    );
  });

  describe('calculateNewCreditEndDate', () => {
    it('should return undefined', () => {
      const result = handler.calculateNewCreditEndDate();
      expect(result).toBeUndefined();
    });
  });
});
