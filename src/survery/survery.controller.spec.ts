import { Test, TestingModule } from '@nestjs/testing';
import { SurveryController } from './survery.controller';
import { SurveryService } from './survery.service';

describe('SurveryController', () => {
  let controller: SurveryController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SurveryController],
      providers: [SurveryService],
    }).compile();

    controller = module.get<SurveryController>(SurveryController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
