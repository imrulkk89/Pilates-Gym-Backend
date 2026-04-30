import { DoorAccessProviderType, PrismaClient } from '@prisma/client';
import { mockDeep } from 'jest-mock-extended';
import { ActivityService } from 'src/activity/activity.service';
import { ActivityType } from 'src/activity/types/activityTypes';
import { AnalyticsService } from 'src/segment/analytics.service';
import { ActivityTrackingHelper } from './activity-tracking.helper';
import { BookingsHelper } from './bookings.helper';
import {
  buildBooking,
  buildClassInstance,
  buildStudio,
  buildUser,
} from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';

describe('ActivityTrackingHelper', () => {
  let mockPrisma: ReturnType<typeof mockDeep<PrismaClient>>;
  let mockActivity: Pick<
    ActivityService,
    'create' | 'update' | 'handleClassAttendanceSideEffects'
  >;
  let mockAnalytics: Pick<AnalyticsService, 'track'>;
  let mockBookingsHelper: { filterConsecutiveBookings: jest.Mock };
  let helper: ActivityTrackingHelper;

  const bookingCreatedRow = (id: string) => ({ id }) as any;

  const buildBookingWithClass = (
    id: string,
    startTime: string,
    endTime: string,
    startDateIso: string,
    activity: { type: ActivityType }[],
  ) => ({
    ...buildBooking({
      id,
      date: new Date(startDateIso),
      studio_id: 'studio-1',
    }),
    class: buildClassInstance({
      start_time: startTime,
      end_time: endTime,
    }),
    activity,
  });

  const baseStudio = () => ({
    ...buildStudio({ id: 'studio-1', timezone: 'UTC' }),
    country: {
      door_access_provider: {
        name: DoorAccessProviderType.VERKADA,
      },
    },
    doorAccessSettings: { accessControlType: 'BOOKING_CONTROL_ACCESS' },
  });

  freezeTime('2030-01-01T08:45:00.000Z');

  beforeEach(() => {
    mockPrisma = mockDeep<PrismaClient>();
    mockActivity = {
      create: jest.fn(),
      update: jest.fn(),
      handleClassAttendanceSideEffects: jest
        .fn()
        .mockResolvedValue(undefined),
    };
    mockAnalytics = {
      track: jest.fn(),
    };
    mockBookingsHelper = {
      filterConsecutiveBookings: jest.fn(),
    };

    (mockPrisma.$transaction as jest.Mock).mockImplementation(async (cb) =>
      cb(mockPrisma),
    );

    helper = new ActivityTrackingHelper(
      mockPrisma as any,
      mockActivity as ActivityService,
      mockAnalytics as AnalyticsService,
      mockBookingsHelper as unknown as BookingsHelper,
    );
  });

  describe('recordBookingAttendedActivity', () => {
    it('marks single booking as attended', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      mockBookingsHelper.filterConsecutiveBookings.mockReturnValue([bookingA]);
      mockPrisma.activity.findFirst.mockResolvedValue(
        bookingCreatedRow('act-created-a'),
      );
      mockPrisma.activity.update.mockResolvedValue({} as any);

      const user = { ...buildUser({ id: 'user-1' }), inviter: null };
      const studio = baseStudio();

      const result = await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA],
      });

      expect(result).toEqual(
        expect.objectContaining({ isError: false, isFirstCheckin: true }),
      );
      expect(result.attendedBookings).toEqual([bookingA]);
      expect(mockPrisma.activity.update).toHaveBeenCalledTimes(1);
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).toHaveBeenCalledWith(
        'user-1',
        { id: 'studio-1', timezone: 'UTC' },
        'DoorAccess',
      );
    });

    it('marks two consecutive bookings as attended', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      const bookingB = buildBookingWithClass(
        'booking-b',
        '09:50',
        '10:40',
        '2030-01-01T09:50:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      mockBookingsHelper.filterConsecutiveBookings.mockReturnValue([
        bookingA,
        bookingB,
      ]);
      mockPrisma.activity.findFirst
        .mockResolvedValueOnce(bookingCreatedRow('act-created-a'))
        .mockResolvedValueOnce(bookingCreatedRow('act-created-b'));
      mockPrisma.activity.update.mockResolvedValue({} as any);

      const user = { ...buildUser({ id: 'user-1' }), inviter: null };
      const studio = baseStudio();

      const result = await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA, bookingB],
      });

      expect(result).toEqual(
        expect.objectContaining({ isError: false, isFirstCheckin: true }),
      );
      expect(result.attendedBookings).toEqual([bookingA, bookingB]);
      expect(mockPrisma.activity.update).toHaveBeenCalledTimes(2);
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).toHaveBeenCalledTimes(1);
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).toHaveBeenCalledWith(
        'user-1',
        { id: 'studio-1', timezone: 'UTC' },
        'DoorAccess',
      );
    });

    it('returns already checked in when all qualifying bookings have BOOKING_ATTENDED', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_ATTENDED }],
      );
      const bookingB = buildBookingWithClass(
        'booking-b',
        '09:50',
        '10:40',
        '2030-01-01T09:50:00.000Z',
        [{ type: ActivityType.BOOKING_ATTENDED }],
      );
      mockBookingsHelper.filterConsecutiveBookings.mockReturnValue([
        bookingA,
        bookingB,
      ]);

      const user = { ...buildUser({ id: 'user-1' }), inviter: null };
      const studio = baseStudio();

      const result = await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA, bookingB],
      });

      expect(result).toEqual({ isError: false, isFirstCheckin: false });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).not.toHaveBeenCalled();
    });

    it('returns isFirstCheckin true when some bookings are already attended but at least one is new', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_ATTENDED }],
      );
      const bookingB = buildBookingWithClass(
        'booking-b',
        '09:50',
        '10:40',
        '2030-01-01T09:50:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      mockBookingsHelper.filterConsecutiveBookings.mockReturnValue([
        bookingA,
        bookingB,
      ]);
      mockPrisma.activity.findFirst.mockResolvedValue(
        bookingCreatedRow('act-created-b'),
      );
      mockPrisma.activity.update.mockResolvedValue({} as any);

      const user = { ...buildUser({ id: 'user-1' }), inviter: null };
      const studio = baseStudio();

      const result = await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA, bookingB],
      });

      expect(result).toEqual(
        expect.objectContaining({ isError: false, isFirstCheckin: true }),
      );
      expect(result.attendedBookings).toEqual([bookingB]);
      expect(mockPrisma.activity.update).toHaveBeenCalledTimes(1);
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).toHaveBeenCalledWith(
        'user-1',
        { id: 'studio-1', timezone: 'UTC' },
        'DoorAccess',
      );
    });

    it('returns error when no bookings at studio', async () => {
      const booking = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );

      const user = { ...buildUser({ id: 'user-1' }), inviter: null };
      const studio = baseStudio();

      const result = await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [{ ...booking, studio_id: 'other-studio' }],
      });

      expect(result).toEqual({ isError: true, isFirstCheckin: false });
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).not.toHaveBeenCalled();
    });

    it('returns error when BOOKING_CREATED not found for any qualifying booking', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      mockBookingsHelper.filterConsecutiveBookings.mockReturnValue([bookingA]);
      mockPrisma.activity.findFirst.mockResolvedValue(null);

      const user = { ...buildUser({ id: 'user-1' }), inviter: null };
      const studio = baseStudio();

      const result = await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA],
      });

      expect(result).toEqual({ isError: true, isFirstCheckin: false });
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).not.toHaveBeenCalled();
    });

    it('grants referral credits only once when marking multiple consecutive bookings for first-ever attendance', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      const bookingB = buildBookingWithClass(
        'booking-b',
        '09:50',
        '10:40',
        '2030-01-01T09:50:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      mockBookingsHelper.filterConsecutiveBookings.mockReturnValue([
        bookingA,
        bookingB,
      ]);
      mockPrisma.activity.findFirst
        .mockResolvedValueOnce(bookingCreatedRow('act-created-a'))
        .mockResolvedValueOnce(bookingCreatedRow('act-created-b'));
      mockPrisma.activity.update.mockResolvedValue({} as any);
      mockPrisma.activity.count.mockResolvedValue(2);
      mockPrisma.user.update.mockResolvedValue({} as any);

      const user = {
        ...buildUser({ id: 'user-1' }),
        inviter: { inviter_id: 'inviter-1' },
      };
      const studio = baseStudio();

      await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA, bookingB],
      });

      expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: 'inviter-1' },
        data: { non_expiring_credits: { increment: 3 } },
      });
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).toHaveBeenCalledWith(
        'user-1',
        { id: 'studio-1', timezone: 'UTC' },
        'DoorAccess',
      );
    });

    it('does not grant referral credits when user has prior attended bookings', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      const bookingB = buildBookingWithClass(
        'booking-b',
        '09:50',
        '10:40',
        '2030-01-01T09:50:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      mockBookingsHelper.filterConsecutiveBookings.mockReturnValue([
        bookingA,
        bookingB,
      ]);
      mockPrisma.activity.findFirst
        .mockResolvedValueOnce(bookingCreatedRow('act-created-a'))
        .mockResolvedValueOnce(bookingCreatedRow('act-created-b'));
      mockPrisma.activity.update.mockResolvedValue({} as any);
      mockPrisma.activity.count.mockResolvedValue(5);

      const user = {
        ...buildUser({ id: 'user-1' }),
        inviter: { inviter_id: 'inviter-1' },
      };
      const studio = baseStudio();

      await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA, bookingB],
      });

      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).toHaveBeenCalledWith(
        'user-1',
        { id: 'studio-1', timezone: 'UTC' },
        'DoorAccess',
      );
    });

    it('does not grant referral credits in mixed already-attended/newly-attended scenario where user has prior attendance', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_ATTENDED }],
      );
      const bookingB = buildBookingWithClass(
        'booking-b',
        '09:50',
        '10:40',
        '2030-01-01T09:50:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      mockBookingsHelper.filterConsecutiveBookings.mockReturnValue([
        bookingA,
        bookingB,
      ]);
      mockPrisma.activity.findFirst.mockResolvedValue(
        bookingCreatedRow('act-created-b'),
      );
      mockPrisma.activity.update.mockResolvedValue({} as any);
      mockPrisma.activity.count.mockResolvedValue(2);

      const user = {
        ...buildUser({ id: 'user-1' }),
        inviter: { inviter_id: 'inviter-1' },
      };
      const studio = baseStudio();

      await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA, bookingB],
      });

      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).toHaveBeenCalledWith(
        'user-1',
        { id: 'studio-1', timezone: 'UTC' },
        'DoorAccess',
      );
    });

    it('skips Kisi provider', async () => {
      const bookingA = buildBookingWithClass(
        'booking-a',
        '09:00',
        '09:50',
        '2030-01-01T09:00:00.000Z',
        [{ type: ActivityType.BOOKING_CREATED }],
      );
      const studio = {
        ...baseStudio(),
        country: {
          door_access_provider: {
            name: DoorAccessProviderType.KISI,
          },
        },
      };
      const user = { ...buildUser({ id: 'user-1' }), inviter: null };

      const result = await helper.recordBookingAttendedActivity(user, studio, {
        doorId: 'door-1',
        coordinates: { lat: 0, lng: 0 },
        bookingsToday: [bookingA],
      });

      expect(result).toEqual({ isError: true, isFirstCheckin: false });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(
        mockActivity.handleClassAttendanceSideEffects,
      ).not.toHaveBeenCalled();
    });
  });
});
