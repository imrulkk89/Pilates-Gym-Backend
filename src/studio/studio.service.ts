import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';
import { Prisma } from '@prisma/client';
import { LogExecutionTime } from 'src/decorators/performance.decorator';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class StudioService {
  constructor(private readonly prismaService: PrismaService) {}

  async findAll() {
    const allStudios = await this.prismaService.homeStudio.findMany({
      where: { capacity_settings: { is_pre_launch: false } },
      include: {
        country: true,
        state: true,
        booking_settings: true,
        capacity_settings: true,
      },
    });

    return await Promise.all(
      allStudios.map(async (studio) => {
        const peakSubs = await this.prismaService.subscription.count({
          where: {
            studio_id: studio.id,
            item: { not: { contains: 'Off-Peak' } },
            status: { not: { equals: SubscriptionStatus.CANCELED } },
          },
        });

        const offPeakSubs = await this.prismaService.subscription.count({
          where: {
            studio_id: studio.id,
            item: { contains: 'Off-Peak' },
            status: { not: { equals: SubscriptionStatus.CANCELED } },
          },
        });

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

  async findOne(studioId: string) {
    const studio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
      include: { capacity_settings: true },
    });

    if (studio) {
      const peakSubs = await this.prismaService.subscription.count({
        where: {
          studio_id: studio.id,
          item: { not: { contains: 'Off-Peak' } },
          status: { not: { equals: SubscriptionStatus.CANCELED } },
        },
      });

      const offPeakSubs = await this.prismaService.subscription.count({
        where: {
          studio_id: studio.id,
          item: { contains: 'Off-Peak' },
          status: { not: { equals: SubscriptionStatus.CANCELED } },
        },
      });

      return {
        ...studio,
        peak_plan_members: peakSubs,
        off_peak_plan_members: offPeakSubs,
      };
    }

    return studio;
  }

  @LogExecutionTime()
  async findAllByState(state_id: string) {
    const countPeakPlanMembers = Prisma.sql`
    CAST(
			COALESCE(
			  (SELECT 
            COUNT(id) 
			    FROM public."Subscription" 
			    WHERE 
			   		studio_id = HS.id 
			   		AND item IN ('Casual-Plan', 'Lifestyle-Plan', 'Enthusiast-Plan') 
			   		AND status != ${SubscriptionStatus.CANCELED}
			  )
			) AS INTEGER			
    )`;

    const countOffPeakPlanMembers = Prisma.sql`
      CAST(
        COALESCE(
          (SELECT COUNT(id) FROM public."Subscription" WHERE studio_id = HS.id AND item = 'Off-Peak-Plan' AND status != ${SubscriptionStatus.CANCELED})
        ) AS INTEGER			
      )`;

    const mainQuery = Prisma.sql`
      SELECT 
        HS.id,
        HS.name,
        HS.country_id,
        HS.state_id,
        HS.city,
        HS.address_1,
        HS.address_2,
        HS.timezone,
        CS.is_pre_launch,
        CS.launch_date,
        CS.peak_member_limit,
        CS.off_peak_member_limit,
        ${countPeakPlanMembers} AS peak_plan_members,
        ${countOffPeakPlanMembers} AS off_peak_plan_members,
        (CASE
          WHEN CS.is_peak_registration_enabled AND (CS.peak_member_limit IS NULL OR ${countPeakPlanMembers} < CS.peak_member_limit) THEN true
            ELSE false
        END) AS peak_registration_enabled,
        (CASE
            WHEN CS.is_off_peak_registration_enabled AND (CS.off_peak_member_limit IS NULL OR ${countOffPeakPlanMembers} < CS.off_peak_member_limit) THEN true
            ELSE false
        END) AS off_peak_registration_enabled
      FROM 
        public."HomeStudio" AS HS
      LEFT JOIN 
        public."CapacitySettings" AS CS ON HS.id = CS.studio_id
      WHERE
        HS.state_id = ${state_id}
        AND (
          (CS.launch_date >= NOW() AND CS.is_peak_registration_enabled AND CS.is_pre_launch)
          OR
          (
            (CS.launch_date IS NULL OR CS.launch_date < NOW()) 
            AND CS.is_peak_registration_enabled
          ) 
          OR
          (
            (CS.launch_date IS NULL OR CS.launch_date < NOW()) 
            AND CS.is_off_peak_registration_enabled
          )
        );
    `;

    return await this.prismaService.$queryRaw(mainQuery);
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
}
