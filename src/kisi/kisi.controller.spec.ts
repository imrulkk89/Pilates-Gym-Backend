import { Test, TestingModule } from '@nestjs/testing';
import { KisiController } from './kisi.controller';

describe('KisiController', () => {
  let controller: KisiController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [KisiController],
    }).compile();

    controller = module.get<KisiController>(KisiController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
