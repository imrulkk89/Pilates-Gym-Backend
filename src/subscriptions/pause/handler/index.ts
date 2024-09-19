import { PauseContext } from '../context';

export abstract class PauseHandler {
  protected nextHandler: PauseHandler | null = null;

  setNext(handler: PauseHandler): PauseHandler {
    this.nextHandler = handler;
    return handler;
  }

  async handle(context: PauseContext): Promise<PauseContext> {
    // Perform the handler's specific task
    context = await this.execute(context);

    //If there's a next handler, pass the context to it
    if (this.nextHandler) {
      return this.nextHandler.handle(context);
    }

    return context; // Return the final context if no more handlers
  }

  // Each handler will implement its own logic
  protected abstract execute(context: PauseContext): Promise<PauseContext>;
}
