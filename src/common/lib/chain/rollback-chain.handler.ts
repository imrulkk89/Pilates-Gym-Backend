import { BaseChainHandler } from './base-chain.handler';
import { RollbackCapable } from './interfaces';

export abstract class RollbackChainHandler<T, U>
  extends BaseChainHandler<T>
  implements RollbackCapable<T, U>
{
  async handle(context: T): Promise<T> {
    let originalContext: U;
    const clonedContext = this.cloneContext(context);

    if (clonedContext instanceof Promise) {
      originalContext = await clonedContext;
    } else {
      originalContext = clonedContext;
    }

    try {
      return await super.handle(context);
    } catch (error) {
      await this.rollback(originalContext);
      throw error; // Re-throw the error after rollback
    }
  }

  abstract cloneContext(context: T): Promise<U> | U;
  abstract rollback(context: U): Promise<void>;
}
