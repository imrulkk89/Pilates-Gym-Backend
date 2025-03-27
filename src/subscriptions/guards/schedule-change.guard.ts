import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { SubscriptionsService } from '../subscriptions.service';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';

@Injectable()
export class ScheduleChangeGuard implements CanActivate {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const subscription: SubscriptionResponseDto =
      await this.subscriptionsService.findByUserId(userId);

    if (subscription.scheduled_changes.length) {
      throw new ForbiddenException('You have a scheduled change in progress.');
    }

    return true;
  }
}
