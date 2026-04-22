import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from 'src/prisma/prisma.service';
import { buildStudio } from 'test/factories';
import { mockPrismaService } from 'test/utils/mock-providers';
import { freezeTime } from 'test/utils/freeze-time';
import { StudioService } from './studio.service';

function mockSubscriptionGroupByEmpty(
  prisma: DeepMockProxy<PrismaClient>,
): void {
  // Prisma's groupBy generics are deeply recursive; avoid touching typed subscription delegate.
  (
    prisma as unknown as { subscription: { groupBy: jest.Mock } }
  ).subscription.groupBy.mockResolvedValue([]);
}

describe('StudioService', () => {
  let service: StudioService;
  let prismaService: DeepMockProxy<PrismaClient>;

  freezeTime();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [StudioService, mockPrismaService()],
    }).compile();

    service = module.get(StudioService);
    prismaService = module.get(PrismaService);
  });

  describe('findAll', () => {
    it('excludes archived studios by default', async () => {
      prismaService.homeStudio.findMany.mockResolvedValue([
        buildStudio() as any,
      ]);
      mockSubscriptionGroupByEmpty(prismaService);

      await service.findAll();

      expect(prismaService.homeStudio.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ archived_at: null }),
        }),
      );
    });

    it('includes archived studios when includeArchived is true', async () => {
      prismaService.homeStudio.findMany.mockResolvedValue([
        buildStudio() as any,
      ]);
      mockSubscriptionGroupByEmpty(prismaService);

      await service.findAll({ includeArchived: true });

      expect(prismaService.homeStudio.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
        }),
      );
    });
  });

  describe('findAllByState', () => {
    it('excludes archived studios', async () => {
      prismaService.homeStudio.findMany.mockResolvedValue([
        buildStudio() as any,
      ]);
      mockSubscriptionGroupByEmpty(prismaService);

      await service.findAllByState('state-vic');

      expect(prismaService.homeStudio.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            archived_at: null,
            state_id: 'state-vic',
          }),
        }),
      );
    });
  });

  describe('findAllStudiosByUserCountry', () => {
    it('excludes archived studios', async () => {
      prismaService.user.findUnique.mockResolvedValue({
        country_id: 'country-au',
      } as any);
      prismaService.homeStudio.findMany.mockResolvedValue([
        buildStudio() as any,
      ]);
      mockSubscriptionGroupByEmpty(prismaService);

      await service.findAllStudiosByUserCountry('user-1');

      expect(prismaService.homeStudio.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            archived_at: null,
            country_id: 'country-au',
          }),
        }),
      );
    });
  });
});
