import { Test, TestingModule } from '@nestjs/testing';
import { SurveryService } from './survery.service';

describe('SurveryService', () => {
  let service: SurveryService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [SurveryService],
    }).compile();

    service = module.get<SurveryService>(SurveryService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
