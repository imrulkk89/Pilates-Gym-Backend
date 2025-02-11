import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Subscription } from '@prisma/client';
import { isWithinInterval } from 'date-fns';
import { CreateBookingDto } from '../dto/create-booking.dto';
import {
  SubscriptionRespositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';

@Injectable()
export class BookGuard implements CanActivate {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRespositoryInterface,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];
    const requestBody: CreateBookingDto = request.body;

    if (await this.isBookingWithinPausePeriod(userId, requestBody.date)) {
      throw new ForbiddenException('You can not book a class during pause!');
    }

    return true;
  }

  protected async isBookingWithinPausePeriod(
    userId: string,
    bookingDate: Date,
  ): Promise<boolean> {
    const subscription: Subscription =
      await this.subscriptionRepository.getSubscriptionByUserId(userId);

    return isWithinInterval(bookingDate, {
      start: subscription.pause_date,
      end: subscription.resume_date,
    });
  }
}
