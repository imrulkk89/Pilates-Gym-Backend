import { Handler } from './interfaces';

export abstract class BaseChainHandler<T> implements Handler<T> {
  private nextHandler: Handler<T> | null = null;

  public setNext(handler: Handler<T>): Handler<T> {
    this.nextHandler = handler;
    console.log(
      `Chain: ${this.constructor.name} -> ${handler.constructor.name}`,
    );
    return handler;
  }

  public async handle(context: T): Promise<T> {
    context = await this.execute(context);
    if (this.nextHandler) {
      await this.nextHandler.handle(context);
    }
    console.log(`-- Chain: ${this.constructor.name} executed --`, context);
    return context;
  }

  public reset(): void {
    this.nextHandler = null;
  }

  protected abstract execute(context: T): Promise<T>;
}
