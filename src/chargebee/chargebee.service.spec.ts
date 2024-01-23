import { Test, TestingModule } from '@nestjs/testing';
import { ChargebeeService } from './chargebee.service';

describe('ChargebeeService', () => {
  let service: ChargebeeService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ChargebeeService],
    }).compile();

    service = module.get<ChargebeeService>(ChargebeeService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
