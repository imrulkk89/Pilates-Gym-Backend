import { Injectable } from '@nestjs/common';
import { isAfter } from 'date-fns';
import { PauseContext } from './context/pause-context';
import { BookingService } from 'src/booking/booking.service';
import { BookingDetails } from 'src/booking/types';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

@Injectable()
export class CancelScheduledClassHandler extends BaseChainHandler<PauseContext> {
  constructor(private readonly bookingService: BookingService) {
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
        await this.bookingService.remove(bookedClass.id);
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

    return allScheduledClasses.filter((bookedClass: BookingDetails) =>
      isAfter(bookedClass.date, new Date()),
    );
  }
}
