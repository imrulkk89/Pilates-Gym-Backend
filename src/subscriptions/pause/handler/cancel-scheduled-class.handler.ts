import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { isAfter } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { BookingDetails } from 'src/booking/types';
import { PauseContext } from './context/pause-context';
import { BookingService } from 'src/booking/booking.service';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { HelperService } from 'src/helpers/helper.service';

@Injectable()
export class CancelScheduledClassHandler extends BaseChainHandler<PauseContext> {
  constructor(
    @Inject(forwardRef(() => BookingService))
    private readonly bookingService: BookingService,
    private readonly helperService: HelperService,
  ) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails } = context;

    const allScheduledClasses: BookingDetails[] = await this.findAllBookedClass(
      subscriptionDetails,
      pauseInfo,
    );

    if (allScheduledClasses.length) {
      for (const bookedClass of allScheduledClasses) {
        await this.bookingService.removeSingleBooking(bookedClass.id);
      }
    }

    return context;
  }

  protected async findAllBookedClass(
    subscriptionDetails: SubscriptionDetails,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<BookingDetails[]> {
    const allScheduledClasses = await this.bookingService.findAll(
      subscriptionDetails.user_id,
      {
        startDate: pauseInfo.pause_date,
        endDate: pauseInfo.resume_date,
      },
    );

    const today = await this.helperService.getCurrentDate();

    return allScheduledClasses.filter((bookedClass: BookingDetails) => {
      const timezone = bookedClass.studio.timezone;

      const currentZonedTime = toZonedTime(today, timezone);
      const zonedBookingDate = toZonedTime(bookedClass.date, timezone);

      return isAfter(zonedBookingDate, currentZonedTime);
    });
  }
}
