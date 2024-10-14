import { Injectable } from '@nestjs/common';
import { PauseContext } from './context/pause-context';
import { BookingService } from 'src/booking/booking.service';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { CreateBookingDto } from 'src/booking/dto/create-booking.dto';
import { BookingDetails } from 'src/booking/types';

export type PrevContext = {
  allBookedClasses: BookingDetails[];
};
@Injectable()
export class CancelScheduledClassHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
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

  async cloneContext(context: PauseContext): Promise<PrevContext> {
    const { pauseInfo, subscriptionDetails } = context;
    const allScheduledClasses = await this.findAllBookedClass(
      subscriptionDetails.user_id,
      pauseInfo.pause_date,
      pauseInfo.resume_date,
    );

    return {
      allBookedClasses: allScheduledClasses,
    };
  }
  async rollback(context: PrevContext): Promise<void> {
    const { allBookedClasses } = context;

    const createBookingArr: CreateBookingDto[] = allBookedClasses.map(
      (bookedClass: BookingDetails) => ({
        class_id: bookedClass.class_id,
        studio_id: bookedClass.studio_id,
        user_id: bookedClass.user_id,
        credit_history_id: bookedClass.credit_history_id,
        date: bookedClass.date,
        credit_type: bookedClass.credit_record.credit_type,
      }),
    );

    for (const bookedClass of createBookingArr) {
      await this.bookingService.create(bookedClass.user_id, bookedClass);
    }
  }

  protected async findAllBookedClass(
    userId: string,
    startDate: string,
    endDate: string,
  ): Promise<BookingDetails[]> {
    const searchOptions = {
      startDate,
      endDate,
    };
    return await this.bookingService.findAll(userId, searchOptions);
  }
}
