import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Booking,
  ClassInstance,
  CreditType,
  Prisma,
  ScheduledJobType,
} from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import {
  addDays,
  addMinutes,
  differenceInDays,
  differenceInMinutes,
  endOfDay,
  format,
  isWithinInterval,
  startOfDay,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { ActivityService } from 'src/activity/activity.service';
import { ActivityType, ActivityTypes } from 'src/activity/types/activityTypes';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PRICE_ID } from 'src/chargebee/types';
import {
  bookingCancelDueToAccountDeletionEmail,
  bookingCancelDueToDowngradeEmail,
} from 'src/common/constants/email';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { getTimeDifference } from 'src/helpers/get-time-difference';
import { HelperService } from 'src/helpers/helper.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { bookingCommonMetrics } from 'src/segment/common/metrics';
import { prefixKeys } from 'src/segment/common/utils';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { StudioService } from 'src/studio/studio.service';
import { BookingHelperService } from './booking-helper.service';
import {
  AdminCreateBookingDto,
  CreateBookingDto,
} from './dto/create-booking.dto';
import { RescheduleBookingDto } from './dto/reschedule-booking.dto';
import {
  BookingDetails,
  BookingWithUserAndStudioAndState,
  WaitlistInfo,
} from './types';
import { WaitlistService } from './waitlist.service';

@Injectable()
export class BookingService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly socketLabsService: SocketlabsService,
    private readonly configService: ConfigService,
    private readonly creditHistoryService: CreditHistoryService,
    private readonly chargebeeService: ChargebeeService,
    private readonly waitlistService: WaitlistService,
    private readonly activityService: ActivityService,
    private readonly analyticsService: AnalyticsService,
    private readonly bookingHelperService: BookingHelperService,
    private readonly invoiceService: InvoiceService,
    private readonly schedulerService: SchedulerService,
    private readonly helperService: HelperService,
    @Inject(forwardRef(() => NotificationsService))
    private readonly notificationsService: NotificationsService,
    private readonly studioService: StudioService,
  ) {}

  async create(
    userId: string,
    createBookingDto: CreateBookingDto,
    { isAdminAction = false }: { isAdminAction?: boolean } = {},
  ): Promise<Booking> {
    const isClassAfterSubscriptionEnd =
      await this.bookingHelperService.isClassAfterSubscriptionEndDate(
        userId,
        createBookingDto.date,
      );

    if (isClassAfterSubscriptionEnd) {
      throw new HttpException(
        'Unable to Book: Class is after your subscription ends!',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    let classId: string = createBookingDto.class_id;
    let classInstance: ClassInstance;

    if (!createBookingDto.instance) {
      classInstance = await this.createClassInstance(createBookingDto);

      if (!classInstance) {
        throw new HttpException(
          'Unable to create class instance!',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      classId = classInstance.id;
    } else {
      classInstance = await this.prismaService.classInstance.findUnique({
        where: {
          id: classId,
        },
      });
    }

    if (classInstance.is_deleted) {
      throw new HttpException(
        'This class has been deleted!',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const userBookedOnce = await this.prismaService.booking.findFirst({
      where: {
        user_id: userId,
        class_id: classId,
        deleted_at: null,
      },
    });

    if (userBookedOnce) {
      throw new HttpException(
        'You are already booked into this class!',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    const waitingInfo: any = await this.waitListDetails(
      classId,
      createBookingDto.studio_id,
      createBookingDto.date,
    );

    if (createBookingDto.is_waitlist) {
      if (!waitingInfo.is_wait_list_enabled)
        throw new HttpException(
          'Waitlist is not enabled!',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );

      if (
        waitingInfo.waitlist_position &&
        waitingInfo.wait_list_spaces === waitingInfo.waitlist_position
      )
        throw new HttpException(
          'Waitlist is full!',
          HttpStatus.EXPECTATION_FAILED,
        );

      if (!waitingInfo.waitlist_position) {
        createBookingDto.waitlist_position = 1;
      } else {
        createBookingDto.waitlist_position = waitingInfo.waitlist_position + 1;
      }
    } else {
      // Handles edge case where 2 users book a class at the same time
      // and it changes to waitlist for the second user.
      // i.e. If createBookingDto.is_waitlist === false, check if we exceed class size
      if (waitingInfo && waitingInfo.booked_slots >= waitingInfo.class_size) {
        throw new HttpException(
          'Class no longer has any open slots',
          HttpStatus.EXPECTATION_FAILED,
        );
      }
    }

    const userInfo = await this.prismaService.user.findUnique({
      where: { id: userId },
      include: {
        subscription: {
          include: { chargebee: true },
        },
        country: {
          include: {
            door_access_provider: true,
          },
        },
      },
    });

    if (!isAdminAction) {
      await this.bookingHelperService.canUserBookClass(
        userId,
        userInfo.subscription,
      );
    }

    if (createBookingDto.date < new Date() && !isAdminAction) {
      throw new ForbiddenException('You can not book a class in the past!');
    }

    const isCreditAvailable: boolean =
      await this.bookingHelperService.isCreditAvailable(
        userId,
        createBookingDto.credit_type,
        createBookingDto.date,
      );

    if (
      !isCreditAvailable &&
      createBookingDto.credit_type !== CreditType.PURCHASED
    ) {
      throw new HttpException(
        'Insufficient credits!',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

    let purchaseClassInvoiceId = null;
    if (createBookingDto.credit_type === CreditType.PURCHASED) {
      try {
        const [singleClassPriceId, studioShippingAddress] = await Promise.all([
          this.helperService.getPriceIdFromUserPlanSet(
            userId,
            PRICE_ID.SINGLE_CLASS,
          ),
          this.studioService.getStudioShippingAddressById(
            createBookingDto.studio_id,
          ),
        ]);

        const { invoice } = await this.chargebeeService.createCharge(
          userInfo.chargebee_id,
          singleClassPriceId,
          { shippingAddress: studioShippingAddress },
        );
        //create invoice
        const purchaseInvoice =
          await this.invoiceService.createOrUpdate(invoice);
        for (const transaction of invoice.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoice,
            transaction,
            {
              transactionType: 'charge',
            },
          );
        }

        purchaseClassInvoiceId = purchaseInvoice.id;
      } catch (error) {
        console.log(error);
        throw new HttpException(
          'Could not purchase class!',
          HttpStatus.EXPECTATION_FAILED,
        );
      }
    }

    // Record credit history record, if not waitlist:
    let creditTransaction = null;
    if (!createBookingDto.is_waitlist) {
      creditTransaction = await this.creditHistoryService.create({
        user_id: userId,
        reason: 'booking',
        credit_type: createBookingDto.credit_type,
      });
    }

    const booking = await this.prismaService.booking.create({
      data: {
        class_id: classId,
        studio_id: createBookingDto.studio_id,
        user_id: userId,
        date: createBookingDto.date,
        is_waitlist: createBookingDto.is_waitlist,
        waitlist_position: createBookingDto.waitlist_position,
        credit_history_id: creditTransaction?.id ?? null,
        invoice_id: purchaseClassInvoiceId ?? null,
      },
      include: {
        class: {
          include: {
            class_type: true,
            _count: { select: { bookings: { where: { deleted_at: null } } } },
          },
        },
        studio: {
          include: { booking_settings: true, state: true },
        },
        user: true,
        credit_record: true,
      },
    });

    const zonedTime = toZonedTime(booking.date, booking.studio.timezone);

    // Send email + call segment for no credits if needed
    if (
      createBookingDto.credit_type !== CreditType.PURCHASED &&
      !(await this.bookingHelperService.isCreditAvailable(
        userId,
        createBookingDto.credit_type,
        createBookingDto.date,
      ))
    ) {
      // Segment call
      try {
        const metrics = bookingCommonMetrics(userInfo, booking);
        const renewalDate = userInfo.subscription.credit_end_date;

        await this.analyticsService.track(
          'USED_ALL_CLASS_CREDITS',
          { userId },
          {
            ...metrics,
            used_last_credit_date: new Date(),
            renewal_date: renewalDate,
            days_left_until_renewal: differenceInDays(new Date(), renewalDate),
          },
        );
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Segment error')
          .captureException(error);
      }

      if (!isAdminAction) {
        // Send no credits email
        await this.socketLabsService.sendNoCreditsEmail(userInfo);
      }
    }

    // Create activity for booking
    const activity: any = {
      user_id: userId,
      booking_id: booking.id,
      type: ActivityType.BOOKING_CREATED,
      event_name: ActivityTypes[ActivityType.BOOKING_CREATED],
      created_at: booking.created_at,
    };

    await this.activityService.create(activity);

    // Set cron for No Show Fee after class ends if studio charges this fee
    // and booking is not waitlist
    if (
      !booking.is_waitlist &&
      booking.studio.booking_settings.is_no_show_charged
    ) {
      this.schedulerService.createOrUpdateSchedule(
        addDays(booking.class.end_date, 1), // No show fee is charged 24 hours after class ends
        ScheduledJobType.BOOKING_NO_SHOW,
        true, // if not becomes is_active: false and does not restart on server restart
        {
          booking_id: booking.id,
        },
      );
    }

    // Segment call
    try {
      const metrics: any = bookingCommonMetrics(userInfo, {
        ...booking,
        is_admin_action: isAdminAction,
      });
      let eventName = 'BOOK_CLASS';

      if (booking.is_waitlist) {
        eventName = 'JOIN_CLASS_WAITING_LIST';
        metrics.join_waitinglist_date = booking.created_at;
      }

      if (createBookingDto.credit_type === CreditType.PURCHASED) {
        eventName = 'BUYS_SINGLE_CLASS';
        metrics.purchase_date = booking.created_at;
      }

      metrics.is_invited = !!createBookingDto.inviter_booking_id;

      await this.analyticsService.track(eventName, { userId }, { ...metrics });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Segment error')
        .captureException(error);
    }

    if (!isAdminAction) {
      const formattedDate = `${format(zonedTime, 'iiii do MMMM')} at ${format(zonedTime, 'p')}`;
      const studioAddress = [
        booking.studio.address_1,
        booking.studio.city,
        booking.studio.state?.name,
        booking.studio.postal_code,
      ]
        .filter(Boolean)
        .join(', ');

      if (booking.is_waitlist) {
        // Send waitlist confirm email
        await this.socketLabsService.sendWaitlistJoinedEmail(userInfo, {
          event_name: `${booking.class.class_type.name} Class`,
          event_start: formattedDate,
          studio_name: booking.studio.name,
          studio_address: studioAddress,
          cta_link: `${this.configService.get('CLIENT_URL')}/my-classes?bookingId=${booking.id}`,
        });
      } else {
        // Send booking confirm email
        await this.socketLabsService.sendBookingSuccessEmail(userInfo, {
          event_name: `${booking.class.class_type.name} Class`,
          event_start: formattedDate,
          studio_name: booking.studio.name,
          studio_address: studioAddress,
          cta_link: `${this.configService.get('CLIENT_URL')}/my-classes?bookingId=${booking.id}`,
          map_url: booking.studio.google_maps_url,
          cta_studio_details: `${this.configService.get('CLIENT_URL')}/my-classes?bookingId=${booking.id}&openStudioDetails=true`,
        });
      }
    }

    // Send notification to inviter
    if (createBookingDto.inviter_booking_id) {
      const inviterBooking = await this.prismaService.booking.findUnique({
        where: { id: createBookingDto.inviter_booking_id },
        include: {
          user: true,
          class: { include: { class_type: true } },
          studio: { include: { booking_settings: true, state: true } },
        },
      });

      if (inviterBooking) {
        // Create Class Invite
        await this.createClassInvite(inviterBooking, booking);

        // Send email & notification in DB to inviter
        await this.sendInviteAcceptedNotification(
          inviterBooking,
          booking,
          zonedTime,
        );
      }
    }

    return booking;
  }

  async adminBookingCreate(createBookingDto: AdminCreateBookingDto) {
    return this.create(createBookingDto.user_id, createBookingDto, {
      isAdminAction: true,
    });
  }

  async bulkCreate(
    userId: string,
    bookings: CreateBookingDto[],
  ): Promise<
    { class_id: string; success: boolean; booking?: Booking; error?: string }[]
  > {
    const results: {
      class_id: string;
      success: boolean;
      booking?: Booking;
      error?: string;
    }[] = [];

    const subscription = await this.prismaService.subscription.findFirst({
      where: { user_id: userId },
    });

    for (const bookingDto of bookings) {
      if (
        subscription?.pause_date &&
        subscription?.resume_date &&
        isWithinInterval(bookingDto.date, {
          start: subscription.pause_date,
          end: subscription.resume_date,
        })
      ) {
        results.push({
          class_id: bookingDto.class_id,
          success: false,
          error: 'You cannot book when your subscription is paused',
        });
        continue;
      }

      try {
        const booking = await this.create(userId, bookingDto);
        results.push({
          class_id: booking.class_id,
          success: true,
          booking,
        });
      } catch (error) {
        results.push({
          class_id: bookingDto.class_id,
          success: false,
          error:
            error instanceof HttpException
              ? error.message
              : 'Failed to create booking',
        });
      }
    }

    return results;
  }

  async updateCalendarEventId(
    userId: string,
    bookingId: string,
    calendarEventId: string | null,
  ): Promise<Booking> {
    try {
      return await this.prismaService.booking.update({
        where: { id: bookingId, user_id: userId, deleted_at: null },
        data: { calendar_event_id: calendarEventId },
      });
    } catch (error) {
      // P2025: Prisma's "record not found" error, raised when no row matches
      // the where clause (i.e. the booking is missing, owned by another user,
      // or already soft-deleted). Re-read to map it to the right HTTP error.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        const existing = await this.prismaService.booking.findUnique({
          where: { id: bookingId },
        });
        if (!existing || existing.user_id !== userId) {
          throw new ForbiddenException(
            'You are not authorized to update this booking.',
          );
        }
        if (existing.deleted_at) {
          throw new BadRequestException(
            'This booking has already been cancelled.',
          );
        }
      }
      throw error;
    }
  }

  async findById(id: string): Promise<BookingDetails> {
    try {
      const booking = await this.prismaService.booking.findUniqueOrThrow({
        where: { id },
        include: {
          studio: {
            include: { booking_settings: true },
          },
          class: {
            include: {
              _count: {
                select: {
                  bookings: {
                    where: { deleted_at: null },
                  },
                },
              },
              class_type: { include: { class_level: true } },
            },
          },
          credit_record: true,
          rating: true,
        },
      });
      return {
        ...booking,
        class: {
          ...booking.class,
          booked_slots: booking.class._count.bookings,
          is_class_full:
            booking.class._count.bookings >= booking.class.class_size,
        },
      };
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Find booking error')
        .captureException(error);

      console.error('Find booking error: ', error);

      throw error;
    }
  }

  async findAll(
    userId: string,
    options: {
      limit?: number;
      order?: string;
      active?: boolean;
      startDate?: string;
      endDate?: string;
    } = null,
  ): Promise<BookingDetails[]> {
    const query: any = {
      where: {
        user_id: userId,
        deleted_at: null,
      },
      include: {
        studio: {
          include: { booking_settings: true },
        },
        class: {
          include: {
            _count: {
              select: {
                bookings: {
                  where: { deleted_at: null },
                },
              },
            },
            class_type: { include: { class_level: true } },
          },
        },
        credit_record: true,
        rating: true,
      },
    };

    if (options?.startDate && options?.endDate) {
      const userSubscriptionInfo =
        await this.prismaService.subscription.findFirst({
          where: {
            user: {
              id: userId,
            },
          },
          include: {
            studio: true,
          },
        });

      const timezone = userSubscriptionInfo.studio.timezone;

      const zonedStatDate: Date = toZonedTime(
        new Date(options.startDate),
        timezone,
      );

      const zonedEndDate: Date = toZonedTime(
        new Date(options.endDate),
        timezone,
      );
      query.where.date = {
        gte: fromZonedTime(startOfDay(zonedStatDate), timezone),
        lte: fromZonedTime(endOfDay(zonedEndDate), timezone),
      };
    }

    if (options?.limit) query.take = options.limit;
    if (options?.order) query.orderBy = { date: options.order };
    // Active is a boolean, so we'd like to know if it is false as well
    if (options?.active !== null && options?.active !== undefined) {
      // query for bookings after now if active is true
      if (options.active) {
        query.where.date = { gt: new Date() };
      } else {
        // query for bookings before now if active is false
        query.where.date = { lt: new Date() };
      }
    }

    const bookings: any[] = await this.prismaService.booking.findMany(query);

    // To maintain parity with Offered Classes endpoint
    const modifiedBookings = bookings.map((booking) => ({
      ...booking,
      class: {
        ...booking.class,
        booked_slots: booking.class._count.bookings,
        is_class_full:
          booking.class._count.bookings >= booking.class.class_size,
      },
    }));

    return modifiedBookings;
  }

  async findBookingsByDate(
    userId: string,
    startDate: Date | string,
    endDate?: Date | string,
    {
      timezone,
      setStartDateToMidnight = true, // Defaults to true for most cases
      includeFullEndDay,
      excludeWaitlist,
    }: {
      timezone?: string;
      setStartDateToMidnight?: boolean;
      includeFullEndDay?: boolean;
      excludeWaitlist?: boolean;
    } = {},
    studioId?: string,
  ) {
    try {
      const { dayStart, dayEnd } =
        this.bookingHelperService.getAdjustedDateRange(startDate, endDate, {
          timezone,
          includeFullEndDay,
        });

      const whereCondition: any = {
        user_id: userId,
        deleted_at: null,
        date: {
          gt: setStartDateToMidnight ? dayStart : startDate,
        },
      };

      if (dayEnd) {
        whereCondition.date.lt = dayEnd;
      }

      if (studioId) {
        whereCondition.studio_id = studioId;
      }

      // Exclude waitlist bookings if requested (for active/open bookings only)
      if (excludeWaitlist) {
        whereCondition.is_waitlist = false;
      }

      return await this.prismaService.booking.findMany({
        where: whereCondition,
        include: {
          class: true,
          activity: true,
        },
        orderBy: {
          date: 'asc',
        },
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Find bookings error')
        .captureException(error);

      console.error('Find bookings error: ', error);

      throw error;
    }
  }

  async removeSingleBooking(
    id: string,
    { isRescheduled = false }: { isRescheduled?: boolean } = {},
  ) {
    try {
      const removedBooking: any = await this.removeBooking(id, {
        isRescheduled,
      });

      // Send booking cancellation email
      const removedBookingZonedDate = toZonedTime(
        removedBooking.date,
        removedBooking.studio.timezone,
      );

      await this.socketLabsService.sendBookingCancelEmail(removedBooking.user, {
        studio_name: removedBooking.studio.name,
        date_time: format(removedBookingZonedDate, 'p do iiii'),
      });

      return removedBooking;
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Failed to remove booking')
        .captureException(error);

      console.log('Failed to remove booking: ', error);

      throw new HttpException(error.message, HttpStatus.UNPROCESSABLE_ENTITY);
    }
  }

  async removeExcessBookings(
    userId: string,
    totalClasses: number,
    startDate,
    endDate,
  ) {
    try {
      // Find all the bookings within given date range
      const bookings = await this.findBookingsByDate(
        userId,
        startDate,
        endDate,
      );

      // Check if bookings in the period are more than total classes allowed
      if (bookings.length > totalClasses) {
        // Find excess bookings made, taking out classes closer to end date
        const overBookedClasses = bookings.slice(
          totalClasses - bookings.length,
        );

        const removedBookings = await this.removeBookings(overBookedClasses);

        if (removedBookings.length > 0) {
          await this.socketLabsService.sendBookingsCancelledEmail(
            removedBookings,
            bookingCancelDueToDowngradeEmail,
          );
        }
      }
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Failed to remove excess bookings')
        .captureException(error);

      console.log('Failed to remove excess bookings: ', error);
    }
  }

  async removeBookingsAfterDate(
    userId: string,
    date: Date,
    options: { timezone?: string; setStartDateToMidnight?: boolean } = {},
  ) {
    try {
      // Find all the bookings after given date
      const bookings = await this.findBookingsByDate(
        userId,
        date,
        undefined,
        options,
      );

      if (bookings.length > 0) {
        const removedBookings = await this.removeBookings(bookings);

        return removedBookings;
      }

      return [];
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Failed to remove bookings after a date')
        .captureException(error);

      console.log('Failed to remove excess bookings after a date: ', error);
    }
  }

  async removeBookingsBetweenDates(
    userId: string,
    startDate: Date,
    endDate: Date,
    timezone?: string,
  ) {
    try {
      // Find all the bookings after given date
      const bookings = await this.findBookingsByDate(
        userId,
        startDate,
        endDate,
        { timezone, includeFullEndDay: false },
      );

      if (bookings.length > 0) {
        const removedBookings = await this.removeBookings(bookings);

        return removedBookings;
      }

      return [];
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Failed to remove bookings between given dates')
        .captureException(error);
    }
  }

  async removeBookingsAfterAccountDeletion(userId: string, date: Date) {
    const removedBookings = await this.removeBookingsAfterDate(userId, date);

    if (removedBookings.length > 0) {
      await this.socketLabsService.sendBookingsCancelledEmail(
        removedBookings,
        bookingCancelDueToAccountDeletionEmail,
      );
    }
  }

  private async removeBookings(bookings) {
    // Use `Promise.all` to wait for all async operations
    let removedBookings = await Promise.all(
      bookings.map(async (booking) => {
        try {
          const removedBooking: any = await this.removeBooking(booking.id);
          return removedBooking;
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName(`Failed to remove booking for ID ${booking.id}`)
            .captureException(error);

          console.error(
            `Failed to remove booking for ID ${booking.id}: `,
            error,
          );

          return null;
        }
      }),
    );

    removedBookings = removedBookings
      .filter((booking) => !!booking)
      .sort((firstBooking, secondBooking) =>
        firstBooking.date < secondBooking.date ? -1 : 1,
      );

    return removedBookings;
  }

  private async removeBooking(
    id: string,
    { isRescheduled = false }: { isRescheduled?: boolean } = {},
  ) {
    try {
      const removedBooking = await this.prismaService.booking.update({
        where: { id },
        data: { deleted_at: new Date() },
        include: {
          studio: { include: { booking_settings: true } },
          user: {
            include: {
              subscription: { include: { chargebee: true } },
              country: {
                include: { door_access_provider: true },
              },
            },
          },
          // Included for Admin dashboard activity tab
          class: { include: { class_type: true } },
          activity: true,
          credit_record: true,
          invoice: true,
        },
      });

      const scheduledJob = await this.prismaService.scheduledJob.findFirst({
        where: {
          meta_data: {
            path: ['booking_id'],
            equals: removedBooking.id,
          },
        },
      });

      if (scheduledJob) {
        console.log(`Removing scheduled cron - ${scheduledJob.id}`);
        await this.schedulerService.removeScheduledJob(
          scheduledJob.id,
          `${ScheduledJobType.BOOKING_NO_SHOW}-${scheduledJob.id}`,
        );
      }

      // Init segment properties
      const segmentProps: any = {
        cancellation_date: new Date(),
      };

      // Update activity for booking cancellation
      const bookingActivity = removedBooking.activity.find(
        (item) => item.type === 'booking.created',
      );
      const activity: any = {
        user_id: removedBooking.user_id,
        type: ActivityType.BOOKING_CANCELLED,
        event_name: ActivityTypes[ActivityType.BOOKING_CANCELLED],
        created_at: new Date(),
        event_data: removedBooking,
        booking_id: removedBooking.id,
      };

      if (!bookingActivity) {
        // Create it
        await this.activityService.create(activity);
      } else {
        await this.activityService.update(bookingActivity.id, {
          ...activity,
          booking_id: null, // remove association, since booking is deleted
        });
      }

      if (removedBooking.is_waitlist) {
        // Segment call
        try {
          const metrics = bookingCommonMetrics(
            removedBooking.user,
            removedBooking,
          );

          await this.analyticsService.track(
            'LEAVE_CLASS_WAITING_LIST',
            { userId: removedBooking.user_id },
            {
              ...metrics,
              left_waitinglist_date: new Date(),
            },
          );
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Segment error')
            .captureException(error);
        }

        return this.removeFromWaitlist(removedBooking);
      }

      const cancelTime = differenceInMinutes(removedBooking.date, new Date());
      const cancelLimitInMinutes =
        removedBooking.studio.booking_settings.cancel_limit * 60;

      if (cancelTime >= cancelLimitInMinutes) {
        // Not a late cancellation
        segmentProps.late_cancellation = false;

        // Return credits used
        // Update credit record to note booking was cancelled
        await this.creditHistoryService.update(
          removedBooking.credit_history_id,
          {
            reason: isRescheduled ? 'booking_rescheduled' : 'booking_cancelled',
          },
        );

        if (removedBooking.credit_record.credit_type === CreditType.PURCHASED) {
          const { invoice, transaction, credit_note } =
            await this.chargebeeService.refundSingleClassPurchase(
              removedBooking.invoice.chargebee_id,
              1500,
            );

          // Save invoice + transactions
          await this.invoiceService.createOrUpdate(
            invoice,
            transaction,
            credit_note,
          );

          await this.invoiceService.createOrUpdateTransaction(
            invoice,
            transaction,
            {
              transactionType: 'refund',
            },
          );
        } else {
          // Create new transaction for return
          await this.creditHistoryService.create({
            user_id: removedBooking.user_id,
            reason: 'return',
            credit_type: removedBooking.credit_record.credit_type,
          });
        }

        const deqeueWaitList: Booking[] = await this.prismaService.$queryRaw`
         SELECT
           id,
           user_id
         FROM
           public."Booking"
         WHERE
           is_waitlist = true
           AND deleted_at IS NULL
           AND class_id = ${removedBooking.class_id}
           AND studio_id = ${removedBooking.studio_id}
         ORDER BY
           waitlist_position ASC;
       `;

        // remove from waitlist and assign in that class
        if (deqeueWaitList.length) {
          // Check waitlisted members for credit availability
          let index = 0;
          while (index < deqeueWaitList.length) {
            const isCreditAvailable: boolean =
              await this.bookingHelperService.isCreditAvailable(
                deqeueWaitList[index].user_id,
                CreditType.REGULAR,
                removedBooking.date,
              );

            if (isCreditAvailable) break;

            index++;
          }

          if (index < deqeueWaitList.length) {
            // Charge credit when promotion from waitlist
            const creditTransaction = await this.creditHistoryService.create({
              user_id: deqeueWaitList[index].user_id,
              reason: 'booking',
              credit_type: CreditType.REGULAR,
            });

            // Promote booking
            const promotedBooking = await this.prismaService.booking.update({
              where: { id: deqeueWaitList[index].id },
              data: {
                is_waitlist: false,
                waitlist_position: null,
                credit_history_id: creditTransaction.id,
              },
              include: {
                studio: { include: { booking_settings: true, state: true } },
                user: {
                  include: {
                    subscription: { include: { chargebee: true } },
                    country: {
                      include: { door_access_provider: true },
                    },
                  },
                },
                class: {
                  include: { class_type: true },
                },
              },
            });

            // Set No show cron for promoted booking if studio charges this fee
            if (promotedBooking.studio.booking_settings.is_no_show_charged) {
              this.schedulerService.createOrUpdateSchedule(
                addDays(promotedBooking.class.end_date, 1), // No show fee is charged 24 hours after class ends
                ScheduledJobType.BOOKING_NO_SHOW,
                true, // if not becomes is_active: false and does not restart on server restart
                {
                  booking_id: promotedBooking.id,
                },
              );
            }

            // Update waitlist for other members
            await this.removeFromWaitlist(promotedBooking);

            // Segment call
            try {
              const metrics = bookingCommonMetrics(
                promotedBooking.user,
                promotedBooking,
              );

              await this.analyticsService.track(
                'PROMOTED_FROM_CLASS_WAITLIST',
                { userId: promotedBooking.user_id },
                {
                  ...metrics,
                  promoted_from_waitinglist_date: new Date(),
                },
              );
            } catch (error) {
              Sentry.getCurrentScope()
                .setTransactionName('Segment error')
                .captureException(error);
            }

            // Send waitlist promotion email
            const promotedBookingZonedDate = toZonedTime(
              promotedBooking.date,
              promotedBooking.studio.timezone,
            );

            const studioAddress = [
              promotedBooking.studio.address_1,
              promotedBooking.studio.city,
              promotedBooking.studio.state?.name,
              promotedBooking.studio.postal_code,
            ]
              .filter(Boolean)
              .join(', ');

            await this.socketLabsService.sendWaitlistPromotionEmail(
              promotedBooking.user,
              {
                event_name: `${promotedBooking.class.class_type.name} Class`,
                event_start: `${format(promotedBookingZonedDate, 'do iiii')} at ${format(promotedBookingZonedDate, 'p')}`,
                studio_name: promotedBooking.studio.name,
                studio_address: studioAddress,
                cta_link: `${this.configService.get('CLIENT_URL')}/my-classes?bookingId=${promotedBooking.id}`,
              },
            );
          }
        }
      } else {
        // Late cancellation
        segmentProps.late_cancellation = true;

        // Update credit record to note booking was cancelled late
        // Credit is not returned to member
        await this.creditHistoryService.update(
          removedBooking.credit_history_id,
          {
            reason: 'late_cancellation',
          },
        );

        // Check if late fees is enabled for studio
        const studioBookingSettings =
          await this.prismaService.bookingSettings.findUnique({
            where: { studio_id: removedBooking.studio_id },
          });

        // Only charge user if:
        // 1. Studio charges late fee
        // 2. User has a previous late cancellation
        if (removedBooking.user.has_late_cancellation) {
          if (studioBookingSettings.is_late_cancellation_charged) {
            const [lateCancelFeeId, studioShippingAddress] = await Promise.all([
              this.helperService.getPriceIdFromUserPlanSet(
                removedBooking.user_id,
                PRICE_ID.LATE_CANCELLATION_FEE,
              ),
              this.studioService.getStudioShippingAddressById(
                removedBooking.studio_id,
              ),
            ]);

            // IF so, charge fee
            const { invoice } = await this.chargebeeService.createCharge(
              removedBooking.user.chargebee_id,
              lateCancelFeeId,
              { shippingAddress: studioShippingAddress },
            );

            //create invoice
            await this.invoiceService.createOrUpdate(invoice);
            for (const transaction of invoice.linked_payments) {
              await this.invoiceService.createOrUpdateTransaction(
                invoice,
                transaction,
                {
                  transactionType: 'charge',
                },
              );
            }
          }
        } else {
          await this.prismaService.user.update({
            where: { id: removedBooking.user_id },
            data: {
              has_late_cancellation: true,
            },
          });
        }
      }

      // Segment call
      try {
        const metrics = bookingCommonMetrics(
          removedBooking.user,
          removedBooking,
        );

        await this.analyticsService.track(
          'CANCEL_CLASS',
          { userId: removedBooking.user_id },
          {
            ...metrics,
            ...segmentProps,
          },
        );
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Segment error')
          .captureException(error);
      }

      return removedBooking;
    } catch (error) {
      console.error(error);
      Sentry.captureException(error);
      throw error;
    }
  }

  private async waitListDetails(
    classId: string,
    studioId: string,
    bookingDate: Date,
  ) {
    const result = await this.prismaService.$queryRaw`
     SELECT
       BK.id as booking_id,
       BK.class_id,
       BK.studio_id,
       BK.user_id,
       BS.is_wait_list_enabled,
       BS.wait_list_spaces,
       CI.class_size,
       BK.is_waitlist,
       BK.waitlist_position,
       BK.date,
       CAST(
         COALESCE(
           (
             SELECT COUNT(*)
             FROM public."Booking" AS BKT
             WHERE BKT.class_id = ${classId}
               AND BKT.studio_id = ${studioId}
               AND BKT.deleted_at IS NULL
               AND CAST(BKT.date AS DATE) = ${bookingDate}::DATE
           ),
           0
         ) AS INTEGER
       ) AS booked_slots
     FROM
       public."Booking" AS BK
     JOIN
       public."BookingSettings" AS BS
     ON
       BS.studio_id = BK.studio_id
     JOIN
       public."ClassInstance" AS CI
     ON
       CI.id = BK.class_id
     WHERE
       BK.class_id = ${classId} AND
       BK.studio_id = ${studioId} AND
       BK.deleted_at IS NULL AND
       CAST(BK.date AS DATE) = ${bookingDate}::DATE
     ORDER BY
       BK.waitlist_position DESC NULLS LAST
     LIMIT 1;
     `;

    return result[0];
  }

  private async removeFromWaitlist(removedBooking: Booking) {
    const existingWaitlist: WaitlistInfo[] =
      await this.waitlistService.getCurrentWaitlist(
        removedBooking.class_id,
        removedBooking.studio_id,
      );

    existingWaitlist.forEach((item: WaitlistInfo) => {
      this.waitlistService.addWaitlistBooking(
        item.booking_id,
        item.waitlist_position,
      );
    });

    const orderedWaitlst: WaitlistInfo[] =
      this.waitlistService.getInOrderedWaitlist();

    orderedWaitlst.forEach(async (item: WaitlistInfo) => {
      await this.prismaService.booking.update({
        where: { id: item.booking_id },
        data: {
          waitlist_position: item.waitlist_position,
        },
      });
    });

    this.waitlistService.emptyWaitlistStack();

    return removedBooking;
  }

  private async createClassInstance(createBookingDto: CreateBookingDto) {
    return this.prismaService.$transaction(
      async (tx) => {
        const classTemplate = await tx.classTemplate.findUnique({
          where: { id: createBookingDto.class_id },
          include: {
            schedule: {
              include: { studio: true },
            },
          },
        });

        // Throw if no class template
        if (!classTemplate) {
          throw new BadRequestException(
            'No Class Template found. Cannot create booking',
          );
        }

        if (createBookingDto.studio_id !== classTemplate.schedule.studio.id) {
          throw new BadRequestException(
            'Class Template does not belong to the selected studio. Cannot create booking',
          );
        }

        // Search for existing class instances in the selected studio-local day.
        // The lock serialises first-booking materialisation for this occurrence.
        // As class templates and instances are set once per week,
        // we need to search whether one exists in the selected day - zoned to studio
        const timezone = classTemplate.schedule.studio.timezone;
        const zonedBookingDate = toZonedTime(createBookingDto.date, timezone);
        const localDay = format(zonedBookingDate, 'yyyy-MM-dd');
        const lockKey = `class-instance:${classTemplate.id}:${localDay}`;
        const startTimeZoned = startOfDay(zonedBookingDate);
        const endTimeZoned = endOfDay(zonedBookingDate);

        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(hashtext(${lockKey}))
        `;

        const existingInstances = await tx.classInstance.findMany({
          where: {
            class_template_id: classTemplate.id,
            start_date: {
              gte: fromZonedTime(startTimeZoned, timezone), // start of day in UTC
              lte: fromZonedTime(endTimeZoned, timezone), // end of day in UTC
            },
          },
          orderBy: {
            created_at: 'asc',
          },
        });

        if (existingInstances.length > 0) {
          return (
            existingInstances.find((instance) => !instance.is_deleted) ??
            existingInstances[0]
          );
        }

        const bookingSettings = await tx.bookingSettings.findUnique({
          where: { studio_id: classTemplate.schedule.studio.id },
        });

        if (!bookingSettings) {
          throw new BadRequestException(
            'No booking settings found for Class Template studio. Cannot create booking',
          );
        }

        // startDate === createBookingDto.date, as booking date is already in UTC
        const startDate = createBookingDto.date;
        // endDate === startDate + duration of class
        const endDate = addMinutes(
          startDate,
          getTimeDifference(classTemplate.start_time, classTemplate.end_time),
        );

        return await tx.classInstance.create({
          data: {
            class_template_id: classTemplate.id,
            class_type_id: classTemplate.class_type_id,
            start_time: classTemplate.start_time,
            end_time: classTemplate.end_time,
            start_date: startDate,
            end_date: endDate,
            class_size: bookingSettings.class_size,
            auto_created: true,
          },
        });
      },
      {
        timeout: 10_000,
        maxWait: 5_000,
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    );
  }

  private async sendInviteAcceptedNotification(
    inviterBooking: BookingWithUserAndStudioAndState,
    inviteeBooking: BookingWithUserAndStudioAndState,
    zonedTime: Date,
  ) {
    // Guard sending accepted email for joining waitlist
    if (inviteeBooking.is_waitlist) return;

    // Notification
    try {
      await this.notificationsService.create({
        user_id: inviterBooking.user_id,
        title: `${inviteeBooking.user.first_name} accepted your class invite`,
        description: `${inviteeBooking.user.first_name} ${inviteeBooking.user.last_name} is joining you at the ${format(zonedTime, 'p')} class in ${inviteeBooking.studio.name} on ${format(zonedTime, 'MMM do yyyy')}.`,
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Send invite accepted notification error');
        scope.setExtras({
          inviterBookingId: inviterBooking.id,
          inviteeBookingId: inviteeBooking.id,
        });
        Sentry.captureException(error);
      });
    }

    // Email
    await this.socketLabsService.sendClassInvitationAcceptedEmail(
      inviterBooking.user,
      {
        member_first_name: inviterBooking.user.first_name,
        invitee_first_name: inviteeBooking.user.first_name,
        class_time: format(zonedTime, 'p'),
        class_date: format(zonedTime, 'MMM do yyyy'),
        studio_name: inviterBooking.studio.name,
        studio_address: [
          inviterBooking.studio.address_1,
          inviterBooking.studio.city,
          inviterBooking.studio.state?.name,
          inviterBooking.studio.postal_code,
        ]
          .filter(Boolean)
          .join(', '),
        cta_link: `${this.configService.get('CLIENT_URL')}/my-classes?bookingId=${inviterBooking.id}`,
      },
    );
  }

  private async createClassInvite(
    inviterBooking: Booking,
    inviteeBooking: Booking,
  ) {
    if (inviterBooking.user_id === inviteeBooking.user_id) return;

    try {
      await this.prismaService.classInvite.create({
        data: {
          inviter_booking_id: inviterBooking.id,
          inviter_user_id: inviterBooking.user_id,
          invitee_booking_id: inviteeBooking.id,
          invitee_user_id: inviteeBooking.user_id,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Log to Sentry to see if this is happening
        Sentry.withScope((scope) => {
          scope.setTransactionName('Class invite already exists');
          scope.setExtras({
            inviterBookingId: inviterBooking.id,
            inviteeBookingId: inviteeBooking.id,
          });
          Sentry.captureException(error);
        });

        // If invite already exists, do nothing
        return;
      }

      Sentry.withScope((scope) => {
        scope.setTransactionName('Create class invite error');
        scope.setExtras({
          inviterBookingId: inviterBooking.id,
          inviteeBookingId: inviteeBooking.id,
        });
        Sentry.captureException(error);
      });
    }
  }

  @CatchWithSentry('Failed to reschedule booking', {
    rethrowError: true,
    rethrowStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
  })
  async rescheduleBooking(
    userId: string,
    rescheduleBookingDto: RescheduleBookingDto,
  ) {
    // Add related fields for analytics
    const oldBooking = await this.prismaService.booking.findUniqueOrThrow({
      where: { id: rescheduleBookingDto.old_booking_id },
      include: {
        class: { include: { class_type: true } },
        studio: { include: { booking_settings: true } },
        credit_record: true,
      },
    });

    if (oldBooking.user_id !== userId) {
      throw new ForbiddenException(
        'You are not authorized to cancel this booking.',
      );
    }

    if (oldBooking.deleted_at) {
      throw new BadRequestException('This booking has already been cancelled.');
    }

    const creditType = oldBooking.credit_record?.credit_type;

    if (creditType === CreditType.PURCHASED) {
      throw new BadRequestException(
        'Purchased bookings cannot be rescheduled.',
      );
    }

    // First remove old booking to free up credits
    await this.removeBooking(rescheduleBookingDto.old_booking_id, {
      isRescheduled: true,
    });
    const newBooking = await this.create(userId, {
      ...rescheduleBookingDto,
      credit_type: creditType ?? CreditType.REGULAR,
    });

    // Segment call
    try {
      const user = await this.prismaService.user.findUniqueOrThrow({
        where: { id: newBooking.user_id },
        include: {
          subscription: { include: { chargebee: true } },
          country: { include: { door_access_provider: true } },
        },
      });

      const metrics = bookingCommonMetrics(user, newBooking);
      const oldBookingMetrics = bookingCommonMetrics(user, oldBooking);

      await this.analyticsService.track(
        'Class_Rescheduled',
        { userId: newBooking.user_id },
        {
          ...prefixKeys('new', metrics),
          ...prefixKeys('old', oldBookingMetrics),
        },
      );
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Reschedule booking - Segment error');
        scope.setExtras({
          oldBookingId: rescheduleBookingDto.old_booking_id,
          newBookingId: newBooking.id,
        });
        Sentry.captureException(error);
      });
    }

    return newBooking;
  }
}
