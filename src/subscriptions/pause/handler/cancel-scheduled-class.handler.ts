import { Injectable } from '@nestjs/common';
import { PauseContext } from './context/pause-context';
import { BookingService } from 'src/booking/booking.service';
import { BookingDetails } from 'src/booking/types';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';

@Injectable()
export class CancelScheduledClassHandler extends BaseChainHandler<PauseContext> {
  constructor(private readonly bookingService: BookingService) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails } = context;

    const allScheduledClasses: BookingDetails[] = await this.findAllBookedClass(
      subscriptionDetails.user_id,
      pauseInfo.pause_date,
      pauseInfo.resume_date,
    );

    if (allScheduledClasses.length) {
      for (const bookedClass of allScheduledClasses) {
        await this.bookingService.remove(bookedClass.id);
      }
    }

    return context;
  }

  protected async findAllBookedClass(
    userId: string,
    startDate: string,
    endDate: string,
  ): Promise<BookingDetails[]> {
    return await this.bookingService.findAll(userId, {
      startDate,
      endDate,
    });
  }
}
