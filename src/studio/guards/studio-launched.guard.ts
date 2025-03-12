import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  SubscriptionRespositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { StudioService } from '../studio.service';
import { isAfter } from 'date-fns';

/**
  Prevents certain actions if the studio is not yet launched
*/
@Injectable()
export class StudioLaunchedGuard implements CanActivate {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    readonly subscriptionRepository: SubscriptionRespositoryInterface,
    readonly studioService: StudioService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const userSubscription: SubscriptionDetails =
      await this.subscriptionRepository.getSubscriptionByUserId(userId);

    // Get studio launch date
    const studio = await this.studioService.findOne(userSubscription.studio_id);

    // if launch date in the future (i.e. studio not launched yet), then throw
    if (isAfter(studio.capacity_settings.launch_date, new Date())) {
      throw new ForbiddenException(
        'You cannot perform this action before the studio opens',
      );
    }

    return true;
  }
}
