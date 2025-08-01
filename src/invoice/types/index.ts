import { Prisma } from '@pronto-pilates/pronto-database';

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

export type InvoiceWithUser = Prisma.InvoiceGetPayload<{
  include: {
    user: true;
  };
}>;

export type InvoiceWithAllTransactions = Prisma.InvoiceGetPayload<{
  include: {
    user: true;
    transaction: true;
    booking: {
      include: {
        class: { include: { class_type: true } };
        studio: true;
      };
    };
  };
}>;
