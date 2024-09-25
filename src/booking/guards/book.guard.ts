import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Subscription } from '@prisma/client';
import { isWithinInterval } from 'date-fns';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { BookingRepository } from '../repository/interfaces';
import { BOOKING_REPOSITORY } from '../repository/constants';
import { CreateBookingDto } from '../dto/create-booking.dto';

@Injectable()
export class BookGuard implements CanActivate {
  constructor(
    @Inject(BOOKING_REPOSITORY)
    private readonly bookingRepository: BookingRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];
    const requestBody: CreateBookingDto = request.body;

    if (await this.userIsNoAllowed(userId, requestBody.date)) {
      throw new ForbiddenException('You can not book a class during pause!');
    }

    return true;
  }

  protected async userIsNoAllowed(
    userId: string,
    bookingDate: Date,
  ): Promise<boolean> {
    const subscription: Subscription =
      await this.bookingRepository.getSubscription(userId);

    if (subscription.status === SubscriptionStatus.PAUSED) return true;

    const isDuringPause: boolean = isWithinInterval(bookingDate, {
      start: subscription.pause_date,
      end: subscription.resume_date,
    });

    if (isDuringPause) return true;

    return false;
  }
}
