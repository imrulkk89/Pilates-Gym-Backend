import { Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { LoggerService } from 'src/common/lib/logger.service';
import { BookingService } from 'src/booking/booking.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { StudioWithDoorAccess } from '../types/studio-with-door-access.interface';
import { DoorUnlockStatusResponseType, mapSubscriptionStatusToDoorUnlockResponse } from '../types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from '../types/unlock-door-response.interface';
import { mapStatusToResponse } from './unlock-door-response.helper';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { BookingsHelper } from './bookings.helper';
import { formatInTimeZone } from 'date-fns-tz';

/**
 * Helper class for fetching data required for door unlock validations.
 * Separates data fetching from validation logic to allow validators to be independent and reorderable.
 */
export class UnlockDoorDataFetcher {
  private readonly bookingsHelper: BookingsHelper;

  constructor(
    private readonly prismaService: PrismaService,
    private readonly loggerService: LoggerService,
    private readonly logger: Logger,
    private readonly bookingService: BookingService,
    private readonly invoiceService: InvoiceService,
  ) {
    this.bookingsHelper = new BookingsHelper(this.bookingService);
  }

  /**
   * Fetches user by ID with optional inviter relation.
   * Also validates subscription existence and status (Future/Paused/Cancelled members are rejected).
   * @param userId - The user ID to fetch
   * @param studioId - The studio ID (for logging context)
   * @param options - Options object
   * @param options.includeInviter - Whether to include inviter relation (for referral credits)
   * @returns Object with user if found and subscription is valid, or error response if user not found, no subscription, or invalid subscription status
   */
  async fetchUser(
    userId: string,
    studioId: string,
    options?: { includeInviter?: boolean },
  ): Promise<{ user: any | null; error?: UnlockDoorResponseWithHttpStatus }> {
    const includeInviter = options?.includeInviter ?? false;
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      include: {
        inviter: includeInviter ? true : undefined,
        subscription: {
          include: {
            studio: {
              select: { id: true, name: true, timezone: true },
            },
          },
        },
        country: { include: { door_access_provider: true } },
      },
    });

    if (!user) {
      this.loggerService.error(
        this.logger,
        `User not found for door unlock request. userId: ${userId}, studioId: ${studioId}`,
        {
          transactionName: 'DoorAccess - user not found',
          context: {
            unlock: {
              userId,
              studioId,
            },
          },
        },
      );

      return {
        user: null,
        error: mapStatusToResponse(
          DoorUnlockStatusResponseType.user_not_found,
          {
            message: 'User not found',
          },
        ),
      };
    }

    // Check if user has an active subscription (Future/Paused/Cancelled members cannot access the studio)
    // First check: Does subscription exist?
    if (!user.subscription) {
      this.loggerService.warn(
        this.logger,
        `User without subscription trying to unlock door. userId: ${userId}, studioId: ${studioId}`,
        {
          transactionName: 'DoorAccess - no subscription',
          context: {
            unlock: {
              userId,
              studioId,
            },
          },
        },
      );

      return {
        user: null,
        error: mapStatusToResponse(
          DoorUnlockStatusResponseType.error,
          {
            message: 'You do not have an active membership. Please contact support for assistance.',
          },
        ),
      };
    }

    // Second check: Check for pending invoices (payment due)
    const pendingInvoices = await this.invoiceService.findAllPendingTransactions(userId);
    if (pendingInvoices.length > 0) {
      this.loggerService.warn(
        this.logger,
        `User with pending invoices trying to unlock door. userId: ${userId}, studioId: ${studioId}, pendingInvoicesCount: ${pendingInvoices.length}`,
        {
          transactionName: 'DoorAccess - payment due',
          context: {
            unlock: {
              userId,
              studioId,
              pendingInvoicesCount: pendingInvoices.length,
            },
          },
        },
      );

      return {
        user: null,
        error: mapStatusToResponse(DoorUnlockStatusResponseType.payment_due, {
          data: {
            invoiceId: pendingInvoices[0].id,
          },
        }),
      };
    }

    // Third check: Explicitly check subscription status
    // Users with FUTURE, PAUSED, or CANCELED status cannot access the studio
    const subscriptionStatus = user.subscription.status as SubscriptionStatus;
    const invalidStatuses = [
      SubscriptionStatus.FUTURE,
      SubscriptionStatus.PAUSED,
      SubscriptionStatus.CANCELED,
    ];

    if (invalidStatuses.includes(subscriptionStatus)) {
      this.loggerService.warn(
        this.logger,
        `User with invalid subscription status trying to unlock door. userId: ${userId}, studioId: ${studioId}, subscriptionStatus: ${subscriptionStatus}`,
        {
          transactionName: 'DoorAccess - invalid subscription status',
          context: {
            unlock: {
              userId,
              studioId,
              subscriptionStatus,
            },
          },
        },
      );

      const responseStatus = mapSubscriptionStatusToDoorUnlockResponse[subscriptionStatus] ?? DoorUnlockStatusResponseType.error;
      
      // For FUTURE status only, include the subscription start date in the message
      // For other statuses, default messages are provided in response mapper
      let customMessage: string | undefined;
      if (subscriptionStatus === SubscriptionStatus.FUTURE && user.subscription.start_date && user.subscription.studio.timezone) {
        // format string -> do -> ordinal day (1st, 2nd, 24th), MMM -> month (Jan, Feb, Mar), yyyy -> year (2026)
        const startDate = formatInTimeZone(new Date(user.subscription.start_date), user.subscription.studio.timezone, 'do MMM yyyy');
        customMessage = `Your Pronto Pilates membership will begin on ${startDate}`;
      }

      return {
        user: null,
        error: mapStatusToResponse(
          responseStatus,
          {
            message: customMessage,
          },
        ),
      };
    }

    return { user };
  }

  /**
   * Fetches studio by ID with required relations for door access
   * @param studioId - The studio ID to fetch
   * @param userId - The user ID (for logging context)
   * @returns Object with studio if found, or error response if not found
   */
  async fetchStudio(
    studioId: string,
    userId: string,
  ): Promise<{
    studio: StudioWithDoorAccess | null;
    error?: UnlockDoorResponseWithHttpStatus;
  }> {
    const studio: StudioWithDoorAccess | null =
      await this.prismaService.homeStudio.findUnique({
        where: { id: studioId },
        include: {
          country: {
            include: {
              door_access_provider: true,
            },
          },
          doorAccessSettings: true,
        },
      });

    if (!studio) {
      this.loggerService.error(
        this.logger,
        `Studio not found for door unlock request. userId: ${userId}, studioId: ${studioId}`,
        {
          transactionName: 'DoorAccess - studio not found',
          context: {
            unlock: {
              userId,
              studioId,
            },
          },
        },
      );

      return {
        studio: null,
        error: mapStatusToResponse(
          DoorUnlockStatusResponseType.studio_not_found,
          {
            message: 'Studio not found',
          },
        ),
      };
    }

    // Check if door access provider is configured
    if (!studio.country?.door_access_provider) {
      const studioName = studio.name || 'Unknown';
      const countryName = studio.country?.name || 'Unknown';

      this.loggerService.error(
        this.logger,
        `Door access not configured for studio. userId: ${userId}, studioId: ${studioId}, studioName: ${studioName}, countryName: ${countryName}`,
        {
          transactionName: 'DoorAccess - door access not configured',
          context: {
            unlock: {
              userId,
              studioId,
              studioName,
              countryName,
            },
          },
        },
      );

      return {
        studio: null,
        error: mapStatusToResponse(
          DoorUnlockStatusResponseType.error,
          {
            message: `Door access is not configured for ${studioName} (${countryName}). Please contact support for assistance.`,
          },
        ),
      };
    }

    return { studio };
  }

  /**
   * Fetches bookings for today for the given user and studio
   * Filters out bookings that have already ended to ensure all callers receive only active bookings
   * @param user - The user object (already fetched)
   * @param studio - The studio object with timezone information
   * @returns Array of active bookings for today (filtered to exclude ended bookings, empty array if none found)
   */
  async fetchBookingsToday(
    user: any,
    studio: StudioWithDoorAccess,
    shouldFilterByStudioId: boolean = false,
  ): Promise<any[]> {
    // Pass current date and timezone to booking service
    // The booking service will calculate today's date range in the studio timezone
    // and convert to UTC for the database query
    // Exclude waitlist and cancelled bookings (deleted_at is already filtered in findBookingsByDate)
    const now = new Date();
    const bookingsToday = await this.bookingService.findBookingsByDate(
      user.id,
      now,
      now,
      { timezone: studio.timezone, includeFullEndDay: true, excludeWaitlist: true },
      shouldFilterByStudioId ? studio.id : undefined,
    );

    // Filter out bookings that have already ended
    // This ensures all validators operate on the same active bookings set
    // and prevents incorrect error messages (e.g., "too early" for ended bookings)
    return this.bookingsHelper.filterActiveBookings(bookingsToday, studio.timezone);
  }
}

