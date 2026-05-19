import { Prisma } from '@prisma/client';

export type BookingWithClassAndActivity = Prisma.BookingGetPayload<{
  include: { class: true; activity: true };
}>;
