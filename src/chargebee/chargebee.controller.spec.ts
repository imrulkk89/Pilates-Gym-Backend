import { Test, TestingModule } from '@nestjs/testing';
import { ChargebeeController } from './chargebee.controller';
import { ChargebeeService } from './chargebee.service';

describe('ChargebeeController', () => {
  let controller: ChargebeeController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ChargebeeController],
      providers: [ChargebeeService],
    }).compile();

    controller = module.get<ChargebeeController>(ChargebeeController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
