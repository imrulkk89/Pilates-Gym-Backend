import { HttpService } from '@nestjs/axios';
import { Provider } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { of } from 'rxjs';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { ActivityService } from 'src/activity/activity.service';
import { SEGMENT_ATTENDANCE_QUEUE } from 'src/activity/segment-attendance.constants';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { HelperService } from 'src/helpers/helper.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { StudioService } from 'src/studio/studio.service';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from 'src/subscriptions/repository/subscription.repository.interface';
import { StreakService } from 'src/streak/streak.service';

const providerWithValue = (
  provide: any,
  baseValue: Record<string, any>,
  overrides: Record<string, any> = {},
): Provider => ({
  provide,
  useValue: {
    ...baseValue,
    ...overrides,
  },
});

export const mockPrismaService = (
  overrides: Partial<DeepMockProxy<PrismaClient>> = {},
): Provider => ({
  provide: PrismaService,
  useValue: Object.assign(mockDeep<PrismaClient>(), overrides),
});

export const mockSegmentAttendanceQueue = (
  overrides: Record<string, any> = {},
): Provider => ({
  provide: getQueueToken(SEGMENT_ATTENDANCE_QUEUE),
  useValue: {
    add: jest.fn().mockResolvedValue(undefined),
    getJob: jest.fn().mockResolvedValue(null),
    ...overrides,
  },
});

export const mockConfigService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    ConfigService,
    {
      get: jest.fn(),
    },
    overrides,
  );

export const mockHttpService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    HttpService,
    {
      post: jest.fn().mockReturnValue(of({ data: {} })),
    },
    overrides,
  );

export const mockSocketlabsService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    SocketlabsService,
    {
      sendNoCreditsEmail: jest.fn(),
      sendWaitlistJoinedEmail: jest.fn(),
      sendBookingSuccessEmail: jest.fn(),
      sendBookingCancelEmail: jest.fn(),
      sendBookingsCancelledEmail: jest.fn(),
      sendWaitlistPromotionEmail: jest.fn(),
      sendClassInvitationAcceptedEmail: jest.fn(),
    },
    overrides,
  );

export const mockChargebeeService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    ChargebeeService,
    {
      createCharge: jest.fn(),
      refundSingleClassPurchase: jest.fn(),
    },
    overrides,
  );

export const mockCreditHistoryService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    CreditHistoryService,
    {
      create: jest.fn(),
      update: jest.fn(),
    },
    overrides,
  );

export const mockActivityService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    ActivityService,
    {
      create: jest.fn(),
      update: jest.fn(),
      syncAttendanceSegmentTraits: jest.fn().mockResolvedValue(undefined),
      handleClassAttendanceSideEffects: jest.fn().mockResolvedValue(undefined),
    },
    overrides,
  );

export const mockAnalyticsService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    AnalyticsService,
    {
      track: jest.fn(),
      identify: jest.fn(),
    },
    overrides,
  );

export const mockInvoiceService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    InvoiceService,
    {
      findAllPendingTransactions: jest.fn(),
      createOrUpdate: jest.fn(),
      createOrUpdateTransaction: jest.fn(),
    },
    overrides,
  );

export const mockSchedulerService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    SchedulerService,
    {
      createOrUpdateSchedule: jest.fn(),
      removeScheduledJob: jest.fn(),
    },
    overrides,
  );

export const mockHelperService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    HelperService,
    {
      getPriceIdFromUserPlanSet: jest.fn(),
    },
    overrides,
  );

export const mockNotificationsService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    NotificationsService,
    {
      create: jest.fn(),
    },
    overrides,
  );

export const mockStudioService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    StudioService,
    {
      getStudioShippingAddressById: jest.fn(),
    },
    overrides,
  );

export const mockCreditHistoryRepository = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    CREDIT_HISTORY_REPOSITORY,
    {
      creditStatus: jest.fn(),
      creditHistory: jest.fn(),
      nonExpiringCreditStatus: jest.fn(),
      nonExpiringCreditHistory: jest.fn(),
    },
    overrides,
  );

export const mockStreakService = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    StreakService,
    {
      getStreakData: jest.fn(),
      handleClassAttended: jest.fn(),
      processWeeklyStreakCheck: jest.fn(),
      getAtRiskUsers: jest.fn(),
      filterUsersWithoutBookingThisWeek: jest.fn().mockResolvedValue([]),
      userHasScheduledBookingThisWeek: jest.fn().mockResolvedValue(false),
    },
    overrides,
  );

export const mockSubscriptionRepository = (
  overrides: Record<string, any> = {},
): Provider =>
  providerWithValue(
    SUBSCRIPTION_REPOSITORY_INTERFACE,
    {
      getSubscriptionByUserId: jest.fn(),
      getSubscriptionByChargebeeId: jest.fn(),
      getSubscriptionStatus: jest.fn(),
      updateByUserId: jest.fn(),
      getLastPlan: jest.fn(),
      calculateCouponEndDate: jest.fn(),
    },
    overrides,
  );
