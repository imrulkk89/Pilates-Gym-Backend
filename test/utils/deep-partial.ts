import { Prisma } from '@prisma/client';

type AnyFunction = (...args: unknown[]) => unknown;

type Primitive =
  | string
  | number
  | boolean
  | bigint
  | symbol
  | null
  | undefined
  | Date
  | AnyFunction
  | Prisma.Decimal
  | Prisma.JsonValue;

type DeepPartialArray<T> = Array<DeepPartial<T>>;
type DeepPartialObject<T> = {
  [K in keyof T]?: DeepPartial<T[K]>;
};

type DeepPartialNonPrimitive<T> =
  T extends ReadonlyArray<infer U> ? DeepPartialArray<U> : DeepPartialObject<T>;

export type DeepPartial<T> = T extends Primitive
  ? T
  : DeepPartialNonPrimitive<T>;
