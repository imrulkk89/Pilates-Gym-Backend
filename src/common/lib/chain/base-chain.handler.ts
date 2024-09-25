import { Handler } from './interfaces';

export abstract class BaseChainHandler<T> implements Handler<T> {
  private nextHandler: Handler<T> | null = null;

  public setNext(handler: Handler<T>): Handler<T> {
    this.nextHandler = handler;
    return handler;
  }

  public async handle(context: T): Promise<T> {
    context = await this.execute(context);
    if (this.nextHandler) {
      return this.nextHandler.handle(context);
    }
  }

  protected abstract execute(context: T): Promise<T>;
}
