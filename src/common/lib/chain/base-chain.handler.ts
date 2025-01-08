import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { Handler } from './interfaces';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';

export abstract class BaseChainHandler<T> implements Handler<T> {
  private nextHandler: Handler<T> | null = null;

  public setNext(handler: Handler<T>): Handler<T> {
    this.nextHandler = handler;
    console.log(
      `Chain: ${this.constructor.name} -> ${handler.constructor.name}`,
    );
    return handler;
  }

  public async handle(
    context: T & {
      subscriptionDetails?: SubscriptionDetails;
      chargebeeSubscription?: ChargebeeSubscription;
      pauseInfo?: PauseSubscriptionDto;
    },
  ): Promise<T> {
    context = await this.execute(context);
    if (this.nextHandler) {
      await this.nextHandler.handle(context);
    }
    console.log(`-- Chain: ${this.constructor.name} executed --`, {
      subDBId: context.subscriptionDetails.id,
      chargebeeId: context.chargebeeSubscription.id,
      pauseInfo: context.pauseInfo,
      date: new Date(),
    });
    return context;
  }

  public reset(): void {
    this.nextHandler = null;
  }

  protected abstract execute(context: T): Promise<T>;
}
