import { Prisma } from '@pronto-pilates/pronto-database';

export type StateWithTown = Prisma.StateGetPayload<{
  include: {
    town: true;
  };
}>;

export type StateWithCountryAndTown = StateWithTown &
  Prisma.StateGetPayload<{
    include: {
      country: true;
    };
  }>;
