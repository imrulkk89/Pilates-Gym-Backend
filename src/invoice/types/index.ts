import { Prisma } from '@prisma/client';

export type InvoiceWithUserSubscription = Prisma.InvoiceGetPayload<{
  include: {
    user: {
      include: {
        subscription: {
          include: { studio: true };
        };
        country: {
          include: { door_access_provider: true };
        };  
      };
    };
  };
}>;
