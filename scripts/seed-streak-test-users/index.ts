import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import {
  ChargebeeItem,
  Country,
  CreditType,
  Prisma,
  Survey,
} from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import {
  addDays,
  addMinutes,
  addWeeks,
  endOfDay,
  setHours,
  setMinutes,
  startOfDay,
  startOfISOWeek,
  subWeeks,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { SEGMENT_ATTENDANCE_QUEUE } from 'src/activity/segment-attendance.constants';
import { ActivityType, ActivityTypes } from 'src/activity/types/activityTypes';
import { AuthModule } from 'src/auth/auth.module';
import { AuthService } from 'src/auth/auth.service';
import { CommonModule } from 'src/common/common.module';
import { ORIENTATION_CLASS_TYPE_NAME } from 'src/common/constants';
import { getTimeDifference } from 'src/helpers/get-time-difference';
import { PrismaModule } from 'src/prisma/prisma.module';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { Scenario, SCENARIOS } from './scenarios';

const QUEUE_MOCK = {
  add: async () => undefined,
  getJob: async () => null,
  remove: async () => undefined,
};

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.getOrThrow('REDIS_HOST', 'localhost'),
          port: configService.getOrThrow<number>('REDIS_PORT', 6379),
        },
      }),
      inject: [ConfigService],
    }),
    BullBoardModule.forRoot({ route: '/queues', adapter: ExpressAdapter }),
    CommonModule,
    PrismaModule,
    AuthModule,
  ],
  providers: [
    { provide: getQueueToken(SEGMENT_ATTENDANCE_QUEUE), useValue: QUEUE_MOCK },
    { provide: getQueueToken('crons'), useValue: QUEUE_MOCK },
  ],
})
class SeedStreakTestUsersModule {}

type PreflightStudio = Prisma.HomeStudioGetPayload<{
  include: { booking_settings: true; capacity_settings: true };
}>;

type StudioWithTimezone = PreflightStudio & {
  timezone: string;
  country_id: string;
  plan_set_id: string;
};

type PreflightPlan = Prisma.ChargebeeInfoGetPayload<{
  include: { item_details: true };
}>;

type Preflight = {
  studio: StudioWithTimezone;
  anchorMondayUtc: Date;
  country: Country;
  plan: PreflightPlan;
  defaultItem: ChargebeeItem;
  survey: Survey;
};

type SeedUser = Prisma.UserGetPayload<{ include: { subscription: true } }>;

type SummaryRow = {
  email: string;
  scenario: string;
  current_streak: number | 'n/a';
  longest_streak: number | 'n/a';
  is_at_risk: boolean | 'n/a';
  last_attended_week: string;
};

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,
  tracesSampleRate: 1.0,
});

function computeCurrentStudioMonday(now: Date, timezone: string): Date {
  const zonedNow = toZonedTime(now, timezone);
  return fromZonedTime(startOfISOWeek(zonedNow), timezone);
}

/**
 * Finds the latest ISO week whose Wednesday has fully elapsed in studio-local
 * time, so seeded bookings never land in the future regardless of class time.
 */
function computeAnchorMonday(now: Date, timezone: string): Date {
  const zonedNow = toZonedTime(now, timezone);
  const isoMondayZoned = startOfISOWeek(zonedNow);
  const thursdayStartZoned = startOfDay(addDays(isoMondayZoned, 3));
  const anchorMondayZoned =
    zonedNow.getTime() < thursdayStartZoned.getTime()
      ? subWeeks(isoMondayZoned, 1)
      : isoMondayZoned;

  return fromZonedTime(anchorMondayZoned, timezone);
}

/**
 * `usesLiveProgressionOffsets` scenarios are authored for QA to check in during
 * the current studio week and progress as intended. Once Wednesday has elapsed,
 * the booking-safe anchor is also the current week, so shift those scenarios
 * back one week to keep them ready for a live check-in.
 */
function getLiveProgressionWeekOffsetAdjustment(
  anchorMondayUtc: Date,
  now: Date,
  timezone: string,
): number {
  const currentStudioMondayUtc = computeCurrentStudioMonday(now, timezone);
  return anchorMondayUtc.getTime() === currentStudioMondayUtc.getTime()
    ? -1
    : 0;
}

function getScenarioWeekOffsetAdjustment(
  scenario: Scenario,
  liveProgressionWeekOffsetAdjustment: number,
): number {
  return scenario.usesLiveProgressionOffsets
    ? liveProgressionWeekOffsetAdjustment
    : 0;
}

/**
 * Selects the seed target studio with a 3-tier fallback so QA can seed
 * deterministically against `West Plano` (preferred), the oldest US studio,
 * or as a last resort the oldest non-archived studio (legacy behaviour).
 *
 * All tiers require `archived_at: null` and a non-null timezone so downstream
 * preflight checks remain valid.
 *
 * We use a US Studio to enable check-in's via Verkada, which is easier to test with.
 */
async function findTargetStudio(
  prisma: PrismaService,
): Promise<PreflightStudio | null> {
  const baseWhere: Prisma.HomeStudioWhereInput = {
    archived_at: null,
    timezone: { not: null },
  };
  const include = {
    booking_settings: true,
    capacity_settings: true,
  } as const;

  const westPlano = await prisma.homeStudio.findFirst({
    where: {
      ...baseWhere,
      name: { equals: 'West Plano', mode: 'insensitive' },
    },
    orderBy: { created_at: 'asc' },
    include,
  });
  if (westPlano) {
    console.log(
      `Studio target: West Plano (id=${westPlano.id}, tz=${westPlano.timezone})`,
    );
    return westPlano;
  }

  const firstUs = await prisma.homeStudio.findFirst({
    where: {
      ...baseWhere,
      country: { country_code: 'US' },
    },
    orderBy: { created_at: 'asc' },
    include,
  });
  if (firstUs) {
    console.log(
      `Studio target: first US studio "${firstUs.name}" (id=${firstUs.id}, tz=${firstUs.timezone})`,
    );
    return firstUs;
  }

  const fallback = await prisma.homeStudio.findFirst({
    where: baseWhere,
    orderBy: { created_at: 'asc' },
    include,
  });
  if (fallback) {
    console.log(
      `Studio target: fallback oldest studio "${fallback.name}" (id=${fallback.id}, tz=${fallback.timezone})`,
    );
  }
  return fallback;
}

async function findFirstWednesdayNonOrientationTemplate(
  prisma: PrismaService,
  scheduleId: string,
) {
  return prisma.classTemplate.findFirst({
    where: {
      schedule_id: scheduleId,
      week_day: 'WEDNESDAY',
      class_type: {
        name: { not: ORIENTATION_CLASS_TYPE_NAME },
      },
    },
    orderBy: [{ start_time: 'asc' }, { created_at: 'asc' }],
  });
}

/**
 * Resolves the shared seed dependencies once and fails before mutating data if
 * the environment cannot support every historical Wednesday fixture.
 */
async function resolvePreflight(
  prisma: PrismaService,
  now: Date,
): Promise<Preflight> {
  const studio = await findTargetStudio(prisma);

  if (!studio || !studio.timezone) {
    throw new Error('Pre-flight: no active HomeStudio with timezone');
  }

  if (!studio.country_id) {
    throw new Error(`Pre-flight: no Country for studio ${studio.id}`);
  }

  if (!studio.plan_set_id) {
    throw new Error(`Pre-flight: no PlanSet for studio ${studio.id}`);
  }

  const resolvedStudio = studio as StudioWithTimezone;
  const anchorMondayUtc = computeAnchorMonday(now, resolvedStudio.timezone);

  const country = await prisma.country.findUnique({
    where: { id: resolvedStudio.country_id },
  });
  if (!country) {
    throw new Error(`Pre-flight: no Country for studio ${resolvedStudio.id}`);
  }

  const defaultItemWhere = {
    is_default: true,
    plan_set_prices: { some: { plan_set_id: resolvedStudio.plan_set_id } },
  };

  const plan = await prisma.chargebeeInfo.findFirst({
    where: {
      name: { contains: 'Lifestyle', mode: 'insensitive' },
      item_details: { some: defaultItemWhere },
    },
    include: { item_details: { where: defaultItemWhere } },
  });
  if (!plan || plan.item_details.length === 0) {
    throw new Error(
      'Pre-flight: no Lifestyle ChargebeeInfo with default ChargebeeItem',
    );
  }

  const defaultItem = plan.item_details[0];

  const survey = await prisma.survey.findFirst({ where: { enable: true } });
  if (!survey) throw new Error('Pre-flight: no enabled Survey row');

  const loggedTemplateSlots = new Set<string>();

  for (let offset = -20; offset <= 0; offset++) {
    const weekMondayUtc = addWeeks(anchorMondayUtc, offset);
    const schedule = await prisma.schedule.findFirst({
      where: {
        studio_id: resolvedStudio.id,
        start_date: { lte: weekMondayUtc },
        OR: [{ end_date: null }, { end_date: { gte: weekMondayUtc } }],
      },
      orderBy: { start_date: 'desc' },
    });
    if (!schedule) {
      throw new Error(
        `Pre-flight: no Schedule covers ${weekMondayUtc.toISOString()} for studio ${resolvedStudio.id}. Seed a schedule that starts on or before this date before running this script.`,
      );
    }

    const template = await findFirstWednesdayNonOrientationTemplate(
      prisma,
      schedule.id,
    );
    if (!template) {
      throw new Error(
        `Pre-flight: Schedule ${schedule.id} (covering ${weekMondayUtc.toISOString()}) has no non-orientation Wednesday ClassTemplate. Add one or pick a different anchor.`,
      );
    }

    const templateSlotKey = `${schedule.id}:${template.id}`;
    if (!loggedTemplateSlots.has(templateSlotKey)) {
      loggedTemplateSlots.add(templateSlotKey);
      const templateSlot = `${template.week_day} ${template.start_time}`;
      console.log(`Pre-flight class target: ${templateSlot}`);
    }
  }

  return {
    studio: resolvedStudio,
    anchorMondayUtc,
    country,
    plan,
    defaultItem,
    survey,
  };
}

/**
 * Builds the registration payload used by AuthService so test users still get
 * created through the normal Chargebee-backed signup path.
 */
function buildCreateUserDto(
  scenario: Scenario,
  preflight: Preflight,
): CreateUserDto {
  return {
    first_name: 'Streak',
    last_name: `Test ${scenario.key}`,
    email: scenario.email,
    phone: '+61400000000',
    password: 'Testing123!',
    status: 'active',
    card_no: '4242424242424242',
    card_exp_month: 10,
    card_exp_year: 29,
    card_cvv: '123',
    survey_id: preflight.survey.id,
    studio_id: preflight.studio.id,
    item: preflight.plan.item_id,
    price_ids: [preflight.defaultItem.price_id],
    birth_date: '1995-01-01',
    marketing_email: false,
    marketing_sms: false,
    country_id: preflight.country.id,
    billing_period: preflight.defaultItem.period_unit ?? 'month',
    billing_address: { country: preflight.country.country_code },
    coupon: '',
    accept_terms_privacy: true,
  } as CreateUserDto;
}

/**
 * Reuses deterministic users on reruns, otherwise creates them through the real
 * registration flow and returns whether this run created the account.
 */
async function findOrCreateUser(
  prisma: PrismaService,
  authService: AuthService,
  scenario: Scenario,
  preflight: Preflight,
): Promise<{ user: SeedUser; wasJustCreated: boolean }> {
  const existing = await prisma.user.findUnique({
    where: { email: scenario.email },
    include: { subscription: true },
  });
  if (existing) return { user: existing, wasJustCreated: false };

  await authService.register(
    buildCreateUserDto(scenario, preflight),
    undefined,
  );

  const user = await prisma.user.findUnique({
    where: { email: scenario.email },
    include: { subscription: true },
  });
  if (!user) {
    throw new Error(
      `findOrCreateUser: AuthService.register did not create ${scenario.email}`,
    );
  }

  return { user, wasJustCreated: true };
}

/**
 * Backdates only DB ownership timestamps for newly created users, leaving
 * Chargebee-controlled subscription windows on their real timeline.
 */
async function backdateUser(
  prisma: PrismaService,
  user: { id: string },
  now: Date,
): Promise<void> {
  const historical = subWeeks(now, 22);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { created_at: historical },
    });

    await tx.subscription.update({
      where: { user_id: user.id },
      data: { created_at: historical },
    });
  });
}

/**
 * Removes only the historical fixtures owned by this script so reruns are
 * idempotent without deleting the user, subscription, or Chargebee records.
 */
async function cleanupHistoricalFixtures(
  prisma: PrismaService,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.userStreakEvent.deleteMany({ where: { user_id: userId } });

    try {
      await tx.userStreak.delete({ where: { user_id: userId } });
    } catch (e) {
      if (
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        e.code !== 'P2025'
      ) {
        throw e;
      }
    }

    await tx.activity.deleteMany({
      where: {
        user_id: userId,
        type: {
          in: [ActivityType.BOOKING_CREATED, ActivityType.BOOKING_ATTENDED],
        },
      },
    });
    await tx.booking.deleteMany({ where: { user_id: userId } });
    await tx.creditHistory.deleteMany({
      where: { user_id: userId, reason: 'booking' },
    });
  });
}

/**
 * Finds or creates the first non-orientation Wednesday class for a historical
 * week, using the schedule that actually covered that week.
 */
async function findOrCreateClassInstance(
  prisma: PrismaService,
  studio: { id: string; timezone: string },
  weekMondayUtc: Date,
): Promise<{ id: string; start_date: Date }> {
  const schedule = await prisma.schedule.findFirst({
    where: {
      studio_id: studio.id,
      start_date: { lte: weekMondayUtc },
      OR: [{ end_date: null }, { end_date: { gte: weekMondayUtc } }],
    },
    orderBy: { start_date: 'desc' },
  });
  if (!schedule) {
    throw new Error(
      `findOrCreateClassInstance: no Schedule covers ${weekMondayUtc.toISOString()} for studio ${studio.id}. Pre-flight should have caught this.`,
    );
  }

  const classTemplate = await findFirstWednesdayNonOrientationTemplate(
    prisma,
    schedule.id,
  );
  if (!classTemplate) {
    throw new Error(
      `findOrCreateClassInstance: Schedule ${schedule.id} has no non-orientation Wednesday ClassTemplate. Pre-flight should have caught this.`,
    );
  }

  const wedZoned = addDays(toZonedTime(weekMondayUtc, studio.timezone), 2);
  const [hh, mm] = classTemplate.start_time.split(':').map(Number);
  const startZoned = setMinutes(setHours(startOfDay(wedZoned), hh), mm);
  const startDateUtc = fromZonedTime(startZoned, studio.timezone);
  const endDateUtc = addMinutes(
    startDateUtc,
    getTimeDifference(classTemplate.start_time, classTemplate.end_time),
  );

  const dayStartUtc = fromZonedTime(startOfDay(wedZoned), studio.timezone);
  const dayEndUtc = fromZonedTime(endOfDay(wedZoned), studio.timezone);

  const existing = await prisma.classInstance.findFirst({
    where: {
      class_template_id: classTemplate.id,
      start_date: { gte: dayStartUtc, lte: dayEndUtc },
    },
  });
  if (existing) return { id: existing.id, start_date: existing.start_date };

  const created = await prisma.classInstance.create({
    data: {
      class_template_id: classTemplate.id,
      class_type_id: classTemplate.class_type_id,
      start_time: classTemplate.start_time,
      end_time: classTemplate.end_time,
      start_date: startDateUtc,
      end_date: endDateUtc,
      class_size: 50, // Set to 50 to avoid edge cases with class size
      auto_created: true,
      is_deleted: false,
    },
  });

  return { id: created.id, start_date: created.start_date };
}

/**
 * Seeds the booking-side history for one attended class in its final historical
 * state
 */
async function seedAttendances(
  prisma: PrismaService,
  userId: string,
  studioId: string,
  classInstance: { id: string },
  classDateUtc: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const credit = await tx.creditHistory.create({
      data: {
        user_id: userId,
        reason: 'booking',
        credit_type: CreditType.REGULAR,
        created_at: classDateUtc,
        updated_at: classDateUtc,
      },
    });

    const booking = await tx.booking.create({
      data: {
        class_id: classInstance.id,
        studio_id: studioId,
        user_id: userId,
        date: classDateUtc,
        is_waitlist: false,
        waitlist_position: null,
        credit_history_id: credit.id,
        invoice_id: null,
        deleted_at: null,
        created_at: classDateUtc,
        updated_at: classDateUtc,
      },
    });

    await tx.activity.create({
      data: {
        user_id: userId,
        booking_id: booking.id,
        type: ActivityType.BOOKING_ATTENDED,
        event_name: ActivityTypes[ActivityType.BOOKING_ATTENDED],
        status: 'success',
        created_at: classDateUtc,
        updated_at: classDateUtc,
      },
    });
  });
}

/**
 * Writes the final one-row-per-user streak state directly because StreakService
 * computes weeks from new Date(), which cannot replay historical scenarios.
 */
async function writeStreakState(
  prisma: PrismaService,
  userId: string,
  scenario: Scenario,
  anchorMondayUtc: Date,
  weekOffsetAdjustment: number,
): Promise<void> {
  if (scenario.finalStreak === null) return;

  const fs = scenario.finalStreak;
  const lastAttendedWeek =
    fs.last_attended_week_offset !== null
      ? addWeeks(
          anchorMondayUtc,
          fs.last_attended_week_offset + weekOffsetAdjustment,
        )
      : null;
  const streakStartDate =
    fs.streak_start_date_offset !== null
      ? addWeeks(
          anchorMondayUtc,
          fs.streak_start_date_offset + weekOffsetAdjustment,
        )
      : null;

  await prisma.$transaction(async (tx) => {
    await tx.userStreak.create({
      data: {
        user_id: userId,
        current_streak: fs.current_streak,
        longest_streak: fs.longest_streak,
        streak_start_date: streakStartDate,
        last_attended_week: lastAttendedWeek,
        is_at_risk: fs.is_at_risk,
        first_notified_at: null,
        second_notified_at: null,
      },
    });

    if (scenario.events.length > 0) {
      await tx.userStreakEvent.createMany({
        data: scenario.events.map((ev) => ({
          user_id: userId,
          event_type: ev.event_type,
          streak_value: ev.streak_value,
          week_date: addWeeks(
            anchorMondayUtc,
            ev.week_offset + weekOffsetAdjustment,
          ),
        })),
      });
    }
  });
}

/**
 * Reads the materialised streak row after seeding so the final table reflects
 * the actual state written to the database.
 */
async function buildSummaryRow(
  prisma: PrismaService,
  user: { id: string; email: string },
  scenario: Scenario,
): Promise<SummaryRow> {
  const userStreak = await prisma.userStreak.findUnique({
    where: { user_id: user.id },
  });

  return {
    email: user.email,
    scenario: scenario.key,
    current_streak: userStreak?.current_streak ?? 'n/a',
    longest_streak: userStreak?.longest_streak ?? 'n/a',
    is_at_risk: userStreak?.is_at_risk ?? 'n/a',
    last_attended_week: userStreak?.last_attended_week?.toISOString() ?? 'n/a',
  };
}

/**
 * Runs preflight once, processes each deterministic scenario, and prints the
 * QA-ready summary table before closing the Nest application context.
 */
async function main() {
  const app = await NestFactory.createApplicationContext(
    SeedStreakTestUsersModule,
    { logger: ['error', 'warn', 'log'] },
  );

  const prisma = app.get(PrismaService);
  const authService = app.get(AuthService);
  const now = new Date();
  const preflight = await resolvePreflight(prisma, now);
  const { anchorMondayUtc } = preflight;
  const liveProgressionWeekOffsetAdjustment =
    getLiveProgressionWeekOffsetAdjustment(
      anchorMondayUtc,
      now,
      preflight.studio.timezone,
    );
  const summaryRows: SummaryRow[] = [];

  for (const scenario of SCENARIOS) {
    const { user, wasJustCreated } = await findOrCreateUser(
      prisma,
      authService,
      scenario,
      preflight,
    );

    if (wasJustCreated) {
      await backdateUser(prisma, user, now);
    }

    await cleanupHistoricalFixtures(prisma, user.id);

    const scenarioWeekOffsetAdjustment = getScenarioWeekOffsetAdjustment(
      scenario,
      liveProgressionWeekOffsetAdjustment,
    );
    const seedWeekOffsets = [
      ...new Set([
        ...scenario.attendedWeekOffsets,
        ...(scenario.fillerAttendedWeekOffsets ?? []),
      ]),
    ];
    for (const weekOffset of seedWeekOffsets) {
      const weekMondayUtc = addWeeks(
        anchorMondayUtc,
        weekOffset + scenarioWeekOffsetAdjustment,
      );
      const classInstance = await findOrCreateClassInstance(
        prisma,
        preflight.studio,
        weekMondayUtc,
      );
      await seedAttendances(
        prisma,
        user.id,
        preflight.studio.id,
        classInstance,
        classInstance.start_date,
      );
    }

    await writeStreakState(
      prisma,
      user.id,
      scenario,
      anchorMondayUtc,
      scenarioWeekOffsetAdjustment,
    );
    summaryRows.push(await buildSummaryRow(prisma, user, scenario));
  }

  console.table(summaryRows);

  await app.close();
}

main()
  .then(async () => {
    await Sentry.close(2000);
    console.log('End script');
    process.exit(0);
  })
  .catch(async (e) => {
    console.error(e);
    Sentry.withScope((scope) => {
      scope.setTransactionName('Seed streak test users');
      Sentry.captureException(e);
    });
    await Sentry.close(2000);
    process.exit(1);
  });
