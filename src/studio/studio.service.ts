import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';
import { LogExecutionTime } from 'src/decorators/performance.decorator';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { getHoursStrings } from 'src/studio/helpers/get-working-hours-string';
import getStudioFacilities from 'src/studio/helpers/get-studio-facilities';
import getStudioSocials from 'src/studio/helpers/get-studio-socials';
import { getAddressString } from 'src/studio/helpers/get-address-string';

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

  async getPeakSubsCount(studioId: string) {
    return await this.prismaService.subscription.count({
      where: {
        studio_id: studioId,
        item: { not: { contains: 'Off-Peak' } },
        status: { not: { equals: SubscriptionStatus.CANCELED } },
      },
    });
  }

  async getOffPeakSubsCount(studioId: string) {
    return await this.prismaService.subscription.count({
      where: {
        studio_id: studioId,
        item: { contains: 'Off-Peak' },
        status: { not: { equals: SubscriptionStatus.CANCELED } },
      },
    });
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

  async getStudioDetails(studioId: string) {
    const studio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
      include: {
        state: true,
        country: true,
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
    };

    return data;
  }
}
