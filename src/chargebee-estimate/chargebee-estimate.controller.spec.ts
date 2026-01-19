
import { Test, TestingModule } from '@nestjs/testing';
import { ChargebeeEstimateController } from './chargebee-estimate.controller';

describe('PricingController', () => {
  let controller: ChargebeeEstimateController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ChargebeeEstimateController],
    }).compile();

    controller = module.get<ChargebeeEstimateController>(ChargebeeEstimateController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
