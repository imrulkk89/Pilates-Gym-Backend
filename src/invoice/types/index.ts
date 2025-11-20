import { Prisma } from '@prisma/client';

export type InvoiceWithUserSubscription = Prisma.InvoiceGetPayload<{
  include: {
    user: {
      include: {
        subscription: {
          include: { studio: true };
        };
      };
    };
  };
}>;
