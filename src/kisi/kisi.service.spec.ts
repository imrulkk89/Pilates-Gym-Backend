import { Test, TestingModule } from '@nestjs/testing';
import { KisiService } from './kisi.service';

describe('KisiService', () => {
  let service: KisiService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [KisiService],
    }).compile();

    service = module.get<KisiService>(KisiService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
