import { Injectable } from '@nestjs/common';
import { ChainOfResponsibilityStep } from '@webquarx/design-patterns';
import { Booking } from '@prisma/client';
import { PauseContext } from './context/pause-context';
import { BookingService } from 'src/booking/booking.service';

@Injectable()
export class CancelScheduledClassHandler extends ChainOfResponsibilityStep {
  constructor(private readonly bookingService: BookingService) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails } = context;
    const searchOptions = {
      startDate: pauseInfo.pause_date,
      endDate: pauseInfo.resume_date,
    };
    const allScheduledClasses: Booking[] = await this.bookingService.findAll(
      subscriptionDetails.user_id,
      searchOptions,
    );

    if (allScheduledClasses.length) {
      allScheduledClasses.forEach(async (bookedClass: Booking) => {
        await this.bookingService.remove(bookedClass.id);
      });
    }

    return await super.execute(context);
  }
}
