import { PrismaClient } from '@prisma/client';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { Job } from 'bullmq';
import { ActivityType } from 'src/activity/types/activityTypes';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { HelperService } from 'src/helpers/helper.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { StudioService } from 'src/studio/studio.service';
import { freezeTime } from 'test/utils/freeze-time';
import { PostClassCelebrationJobData, TaskService } from './task.service';

describe('TaskService', () => {
  let service: TaskService;
  let prismaService: DeepMockProxy<PrismaClient>;
  let notificationsService: { create: jest.Mock };

  freezeTime();

  beforeEach(() => {
    prismaService = mockDeep<PrismaClient>();
    notificationsService = { create: jest.fn() };

    service = new TaskService(
      prismaService as unknown as PrismaService,
      {} as unknown as ChargebeeService,
      {} as unknown as InvoiceService,
      {} as unknown as HelperService,
      {} as unknown as StudioService,
      notificationsService as unknown as NotificationsService,
    );
  });

  describe('sendPostClassCelebration', () => {
    const jobData: PostClassCelebrationJobData = {
      booking_id: 'booking-1',
      user_id: 'user-1',
      studio_id: 'studio-1',
      class_type_id: 'ct-1',
      class_template_id: 'tmpl-1',
      start_time: '10:00',
      class_end_date: new Date('2030-01-01T09:45:00.000Z'),
    };

    const buildBookingResult = (overrides: Record<string, unknown> = {}) => ({
      id: 'booking-1',
      user_id: 'user-1',
      studio_id: 'studio-1',
      date: new Date('2030-01-01T09:00:00.000Z'),
      deleted_at: null,
      activity: [{ type: ActivityType.BOOKING_ATTENDED }],
      class: {
        start_time: '10:00',
        start_date: new Date('2030-01-01T09:00:00.000Z'),
        end_date: new Date('2030-01-01T09:45:00.000Z'),
        class_type: { id: 'ct-1', name: 'Reformer' },
        class_template: { week_day: 'WEDNESDAY' },
      },
      studio: { timezone: 'Australia/Melbourne' },
      ...overrides,
    });

    it('creates a celebration notification for an attended booking', async () => {
      (prismaService.booking.findUnique as jest.Mock).mockResolvedValue(
        buildBookingResult(),
      );

      await service.sendPostClassCelebration(jobData);

      expect(notificationsService.create).toHaveBeenCalledTimes(1);
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'user-1',
          title: expect.any(String),
          description: expect.stringContaining('Reformer'),
          meta_data: expect.objectContaining({
            type: 'post_class_celebration',
            studio_id: 'studio-1',
            class_type_id: 'ct-1',
            booking_id: 'booking-1',
          }),
        }),
      );
    });

    it('returns early when booking is not found', async () => {
      prismaService.booking.findUnique.mockResolvedValue(null);

      await service.sendPostClassCelebration(jobData);

      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('returns early when booking is deleted', async () => {
      (prismaService.booking.findUnique as jest.Mock).mockResolvedValue(
        buildBookingResult({ deleted_at: new Date() }),
      );

      await service.sendPostClassCelebration(jobData);

      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('returns early when booking has no BOOKING_ATTENDED activity', async () => {
      (prismaService.booking.findUnique as jest.Mock).mockResolvedValue(
        buildBookingResult({
          activity: [{ type: ActivityType.BOOKING_CREATED }],
        }),
      );

      await service.sendPostClassCelebration(jobData);

      expect(notificationsService.create).not.toHaveBeenCalled();
    });
  });

  describe('process', () => {
    it('routes POST_CLASS_CELEBRATION jobs to sendPostClassCelebration', async () => {
      const spy = jest
        .spyOn(service, 'sendPostClassCelebration')
        .mockResolvedValue(undefined);

      const job = {
        name: 'POST_CLASS_CELEBRATION',
        data: { booking_id: 'b-1' },
      } as unknown as Job;

      await service.process(job);

      expect(spy).toHaveBeenCalledWith({ booking_id: 'b-1' });
    });
  });
});
