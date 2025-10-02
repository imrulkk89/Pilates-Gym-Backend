import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { LogExecutionTime } from 'src/decorators/performance.decorator';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';
import { StudioWithDetails } from './types';

@Injectable()
export class StudioService {
  constructor(private readonly prismaService: PrismaService) {}

  async findAll() {
    const allStudios = await this.prismaService.homeStudio.findMany({
      include: {
        country: true,
        state: true,
        booking_settings: true,
        capacity_settings: true,
        plan_set: {
          include: {
            plan_set_prices: {
              include: {
                price: {
                  include: { chargebee: true },
                },
              },
            },
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    return await Promise.all(
      allStudios.map(async (studio) => {
        const peakSubs = await this.getPeakSubsCount(studio.id);
        const offPeakSubs = await this.getOffPeakSubsCount(studio.id);

        return {
          ...studio,
          peak_plan_members: peakSubs,
          off_peak_plan_members: offPeakSubs,
        };
      }),
    );
  }

  findByKisiGroupId(kisiGroupId: string) {
    return this.prismaService.homeStudio.findFirst({
      where: { kisi_group_id: kisiGroupId },
    });
  }

  findByKisiPlaceId(kisiPlaceId: string) {
    return this.prismaService.homeStudio.findFirst({
      where: { kisi_place_id: kisiPlaceId },
    });
  }

  async getPeakSubsCount(studioId: string | string[]) {
    const isArray = Array.isArray(studioId);
    const studioIds = isArray ? studioId : [studioId];
    const result = await this.prismaService.subscription.groupBy({
      by: ['studio_id'],
      where: {
        studio_id: { in: studioIds },
        item: { not: { contains: 'Off-Peak' } },
        status: { not: { equals: SubscriptionStatus.CANCELED } },
      },
      _count: { _all: true },
    });

    const countMap = new Map(result.map(r => [r.studio_id, r._count._all]));
    
    return isArray 
      ? countMap
      : countMap.get(studioIds[0]) ?? 0;
  }

  async getOffPeakSubsCount(studioId: string | string[]) {
    const isArray = Array.isArray(studioId);
    const studioIds = isArray ? studioId : [studioId];
    const result = await this.prismaService.subscription.groupBy({
      by: ['studio_id'],
      where: {
        studio_id: { in: studioIds },
        item: { contains: 'Off-Peak' },
        status: { not: { equals: SubscriptionStatus.CANCELED } },
      },
      _count: { _all: true },
    });

    const countMap = new Map(result.map(r => [r.studio_id, r._count._all]));
    
    return isArray 
      ? countMap
      : countMap.get(studioIds[0]) ?? 0;
  }

  async findOne(studioId: string) {
    const studio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
      include: {
        capacity_settings: true,
        plan_set: {
          include: {
            plan_set_prices: {
              include: {
                price: {
                  include: { chargebee: true },
                },
              },
            },
          },
        },
      },
    });

    if (studio) {
      const peakSubs = await this.getPeakSubsCount(studio.id);
      const offPeakSubs = await this.getOffPeakSubsCount(studio.id);

      return {
        ...studio,
        peak_plan_members: peakSubs,
        off_peak_plan_members: offPeakSubs,
      };
    }

    return studio;
  }

  @LogExecutionTime()
  async findAllByState(stateId: string) {
    const allStudiosInState = await this.prismaService.homeStudio.findMany({
      where: {
        state_id: stateId,
        capacity_settings: {
          OR: [
            {
              launch_date: { gte: new Date() },
              is_peak_registration_enabled: true,
              is_pre_launch: true,
            },
            {
              OR: [{ launch_date: null }, { launch_date: { lt: new Date() } }],
              is_peak_registration_enabled: true,
            },
            {
              OR: [{ launch_date: null }, { launch_date: { lt: new Date() } }],
              is_off_peak_registration_enabled: true,
            },
          ],
        },
      },
      include: {
        capacity_settings: true,
        plan_set: {
          include: {
            plan_set_prices: {
              include: {
                price: {
                  include: { chargebee: true },
                },
              },
            },
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    return await Promise.all(
      allStudiosInState.map(async (studio) => {
        const peakSubs = await this.getPeakSubsCount(studio.id) as number;
        const offPeakSubs = await this.getOffPeakSubsCount(studio.id) as number;

        return {
          ...studio,
          // Since Prisma has no concept of LEFT JOIN we need to handle for missing capacity_settings
          is_pre_launch: studio?.capacity_settings?.is_pre_launch ?? false,
          launch_date: studio?.capacity_settings?.launch_date ?? null,
          peak_member_limit:
            studio?.capacity_settings?.peak_member_limit ?? null,
          off_peak_member_limit:
            studio?.capacity_settings?.off_peak_member_limit ?? null,
          peak_plan_members: peakSubs,
          off_peak_plan_members: offPeakSubs,
          peak_registration_enabled:
            (studio?.capacity_settings?.is_peak_registration_enabled ??
              false) &&
            (studio?.capacity_settings?.peak_member_limit === null ||
              peakSubs < studio?.capacity_settings?.peak_member_limit),
          off_peak_registration_enabled:
            (studio?.capacity_settings?.is_off_peak_registration_enabled ??
              false) &&
            (studio?.capacity_settings?.off_peak_member_limit === null ||
              offPeakSubs < studio?.capacity_settings?.off_peak_member_limit),
        };
      }),
    );
  }

  async createWaitlist(waitlistData: CreateWaitlistDto) {
    const isWaitlisted = await this.prismaService.studioWaitlist.findUnique({
      where: { user_id: waitlistData.user_id },
      include: {
        studio: true,
      },
    });

    if (isWaitlisted) {
      throw new HttpException(
        `You are already waitlisted in ${isWaitlisted.studio.name}`,
        HttpStatus.CONFLICT,
      );
    }
    return this.prismaService.studioWaitlist.create({ data: waitlistData });
  }

  async findAllStudiosByUserCountry(userId: string): Promise<StudioWithDetails[]> {
    
    const userDetails = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: { country_id: true },
    });

    if(!userDetails?.country_id) {
      throw new HttpException(
        `User country not found`,
        HttpStatus.NOT_FOUND,
      );
    }

    const allStudios = await this.prismaService.homeStudio.findMany({
      where: { country_id: userDetails.country_id },
      include: {
        country: true,
        state: true,
        booking_settings: true,
        capacity_settings: true,
        plan_set: {
          include: {
            plan_set_prices: {
              include: {
                price: {
                  include: { chargebee: true },
                },
              },
            },
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    //Eliminate N+1 counting queries by batching with groupBy
    const studioIds = allStudios.map((s) => s.id);
    
    if (studioIds.length === 0) {
      return [];
    }

    const [peakCounts, offPeakCounts] = await Promise.all([
      this.getPeakSubsCount(studioIds),
      this.getOffPeakSubsCount(studioIds),
    ]);

    const peakMap = peakCounts as Map<string, number>;
    const offPeakMap = offPeakCounts as Map<string, number>;

    return allStudios.map((studio) => ({
      ...studio,
      peak_plan_members: peakMap.get(studio.id) ?? 0,
      off_peak_plan_members: offPeakMap.get(studio.id) ?? 0,
    }));

  }

}
