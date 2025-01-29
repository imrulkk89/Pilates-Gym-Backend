import { Test, TestingModule } from '@nestjs/testing';
import { PauseRepository } from '../../repository/pause.repository';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { ScheduledUnPauseUpdateSubscriptionHandler } from '../schedule-unpause-update-subscription.handler';

class TestableScheduledUnPauseUpdateSubscriptionHandler extends ScheduledUnPauseUpdateSubscriptionHandler {
  calculateNewCreditEndDate(): undefined {
    return super.calculateNewCreditEndDate();
  }

  getPauseType(): PauseType | null {
    return super.getPauseType();
  }
}

describe('ScheduledUnPauseUpdateSubscriptionHandler', () => {
  let handler: TestableScheduledUnPauseUpdateSubscriptionHandler;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableScheduledUnPauseUpdateSubscriptionHandler,
        {
          provide: PauseRepository,
          useValue: {},
        },
      ],
    }).compile();

    handler = module.get<TestableScheduledUnPauseUpdateSubscriptionHandler>(
      TestableScheduledUnPauseUpdateSubscriptionHandler,
    );
  });

  describe('calculateNewCreditEndDate', () => {
    it('should return undefined', () => {
      const result = handler['calculateNewCreditEndDate']();
      expect(result).toBeUndefined();
    });
  });

  describe('getPauseType', () => {
    it('should return null', () => {
      const result = handler['getPauseType']();
      expect(result).toBeNull();
    });
  });
});
