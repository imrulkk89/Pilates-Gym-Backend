import { Test, TestingModule } from '@nestjs/testing';
import { ClassRatingController } from './class-rating.controller';

describe('ClassRatingController', () => {
  let controller: ClassRatingController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClassRatingController],
    }).compile();

    controller = module.get<ClassRatingController>(ClassRatingController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
