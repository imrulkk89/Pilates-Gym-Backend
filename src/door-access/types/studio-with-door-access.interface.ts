import { Prisma } from '@prisma/client';

/**
 * Type for HomeStudio with country, door access provider, and door access settings relations
 */
export type StudioWithDoorAccess = Prisma.HomeStudioGetPayload<{
  include: {
    country: {
      include: {
        door_access_provider: true;
      };
    };
    doorAccessSettings: true;
  };
}>;

