import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { SubscriptionsService } from '../subscriptions.service';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';
import { CustomHttpException } from 'src/common/exceptions/custom-http.exception';
import { SubscriptionErrorCode } from '../constants/error-codes.enum';

@Injectable()
export class ScheduleChangeGuard implements CanActivate {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const subscription: SubscriptionResponseDto =
      await this.subscriptionsService.findByUserId(userId);

    if (subscription.scheduled_changes.length) {
      throw new CustomHttpException(
        'You have a scheduled change in progress.',
        HttpStatus.FORBIDDEN,
        SubscriptionErrorCode.SCHEDULED_CHANGE_IN_PROGRESS,
      );
    }

    return true;
  }
}
