export interface Handler<T> {
  setNext(handler: Handler<T>): Handler<T>;
  handle(context: T): Promise<T>;
}

export interface RollbackCapable<T, U> {
  cloneContext(context: T): Promise<U> | U;
  rollback(context: U): Promise<void>;
}
