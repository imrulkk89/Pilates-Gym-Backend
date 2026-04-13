import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Address } from 'src/chargebee/types';
import { formatStudioShippingAddressForChargebee } from 'src/helpers/shipping-address';
import { PrismaService } from 'src/prisma/prisma.service';
import { getAddressString } from 'src/studio/helpers/get-address-string';
import getStudioFacilities from 'src/studio/helpers/get-studio-facilities';
import getStudioSocials from 'src/studio/helpers/get-studio-socials';
import { getHoursStrings } from 'src/studio/helpers/get-working-hours-string';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';
import { StudioWithDetailsAndMemberStats } from './types';

@Injectable()
export class StudioService {
  constructor(private readonly prismaService: PrismaService) {}

  async findAll(options: { includeArchived?: boolean } = {}) {
    const allStudios = await this.prismaService.homeStudio.findMany({
      where: options.includeArchived ? {} : { archived_at: null },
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

  // Overloads to narrow return type at call sites
  private getSubsCount(
    studioId: string,
    type: 'peak' | 'off-peak',
  ): Promise<number>;
  private getSubsCount(
    studioId: string[],
    type: 'peak' | 'off-peak',
  ): Promise<Map<string, number>>;
  private async getSubsCount(
    studioId: string | string[],
    type: 'peak' | 'off-peak',
  ): Promise<number | Map<string, number>> {
    const baseFilter = { contains: 'Off-Peak' };
    const itemFilter = type === 'peak' ? { not: baseFilter } : baseFilter;

    const isArray = Array.isArray(studioId);
    const studioIds = isArray ? studioId : [studioId];

    if (isArray && studioIds.length === 0) {
      return new Map<string, number>();
    }

    const result = await this.prismaService.subscription.groupBy({
      by: ['studio_id'],
      where: {
        studio_id: { in: studioIds },
        item: itemFilter,
        status: { not: { equals: SubscriptionStatus.CANCELED } },
      },
      _count: { _all: true },
    });

    const countMap = new Map<string, number>(
      result.map((r) => [r.studio_id, r._count._all]),
    );

    return isArray ? countMap : countMap.get(studioIds[0]) ?? 0;
  }

  async getPeakSubsCount(studioId: string): Promise<number>;
  async getPeakSubsCount(studioId: string[]): Promise<Map<string, number>>;
  async getPeakSubsCount(
    studioId: string | string[],
  ): Promise<number | Map<string, number>> {
    return this.getSubsCount(studioId as any, 'peak');
  }

  async getOffPeakSubsCount(studioId: string): Promise<number>;
  async getOffPeakSubsCount(studioId: string[]): Promise<Map<string, number>>;
  async getOffPeakSubsCount(
    studioId: string | string[],
  ): Promise<number | Map<string, number>> {
    return this.getSubsCount(studioId as any, 'off-peak');
  }

  async findOne(studioId: string) {
    const studio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
      include: {
        capacity_settings: true,
        state: true,
        country: true,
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

  async findAllByState(stateId: string) {
    const allStudiosInState = await this.prismaService.homeStudio.findMany({
      where: {
        state_id: stateId,
        archived_at: null,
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
        const peakSubs = await this.getPeakSubsCount(studio.id);
        const offPeakSubs = await this.getOffPeakSubsCount(studio.id);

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

  async findAllStudiosByUserCountry(
    userId: string,
  ): Promise<StudioWithDetailsAndMemberStats[]> {
    const userDetails = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: { country_id: true },
    });

    if (!userDetails?.country_id) {
      throw new HttpException(`User country not found`, HttpStatus.NOT_FOUND);
    }

    const allStudios = await this.prismaService.homeStudio.findMany({
      where: { country_id: userDetails.country_id, archived_at: null },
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

    if (allStudios.length === 0) {
      return [];
    }

    //Eliminate N+1 counting queries by batching with groupBy
    const studioIds = allStudios.map((s) => s.id);
    const [peakCounts, offPeakCounts] = await Promise.all([
      this.getPeakSubsCount(studioIds),
      this.getOffPeakSubsCount(studioIds),
    ]);

    const peakMap = peakCounts;
    const offPeakMap = offPeakCounts;

    return allStudios.map((studio) => ({
      ...studio,
      peak_plan_members: peakMap.get(studio.id) ?? 0,
      off_peak_plan_members: offPeakMap.get(studio.id) ?? 0,
    }));
  }

  async getStudioDetails(studioId: string) {
    const studio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
      include: {
        state: true,
        country: {
          include: {
            door_access_provider: true,
          },
        },
        opening_hours: true,
        booking_settings: true,
        studioFacilities: {
          select: {
            parking_details: true,
            toilets_details: true,
            storage: true,
            air_conditioning: true,
          },
        },
      },
    });

    if (!studio) {
      throw new HttpException('Studio not found', HttpStatus.NOT_FOUND);
    }

    const location = studio?.state.name || studio?.country.name || '';

    const hours = getHoursStrings(studio.opening_hours);

    const address = getAddressString(studio);

    const facilities = getStudioFacilities(studio);

    const socials = getStudioSocials(studio);

    const data = {
      name: studio.name,
      location,
      images: studio.images,
      hours,
      address,
      description: studio.description,
      facilities,
      coordinates: {
        latitude: studio.lat ?? null,
        longitude: studio.long ?? null,
      },
      google_maps_url: studio.google_maps_url,
      google_maps_embed_url: studio.google_maps_embed_url,
      socials,
      studio,
      door_access_provider: studio.country.door_access_provider,
    };

    return data;
  }

  async getStudioShippingAddressById(studioId: string): Promise<Address> {
    const studio = await this.prismaService.homeStudio.findUnique({
      where: {
        id: studioId,
      },
      select: {
        address_1: true,
        postal_code: true,
        city: true,
        state: {
          select: {
            name: true,
          },
        },
        country: {
          select: {
            country_code: true,
          },
        },
      },
    });

    if (!studio) {
      throw new HttpException('Studio not found', HttpStatus.NOT_FOUND);
    }

    const formattedShippingAddress =
      formatStudioShippingAddressForChargebee(studio);
    return formattedShippingAddress;
  }
}
