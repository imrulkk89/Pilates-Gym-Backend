import { Prisma } from '@prisma/client';

export type BookingWithClass = Prisma.BookingGetPayload<{
  include: { class: true };
}>;
