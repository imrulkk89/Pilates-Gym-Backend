import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';

@Injectable()
export class PauseStatusGuard implements CanActivate {
  protected ALLOWED: boolean = false;
  protected NOT_ALLOWED: boolean = true;

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const subscriptionStatus: string =
      await this.subscriptionRepository.getSubscriptionStatus(userId);

    if (this.userIsNotAllowed(subscriptionStatus)) {
      throw new ForbiddenException(this.getErrorMessage(subscriptionStatus));
    }
    return true;
  }

  protected userIsNotAllowed(status: string): boolean {
    if (status === SubscriptionStatus.ACTIVE) return this.ALLOWED;
    return this.NOT_ALLOWED;
  }

  protected getErrorMessage(status: string): string {
    return `Subscription in ${SubscriptionStatus[status]} status cannot be paused.`;
  }
}
