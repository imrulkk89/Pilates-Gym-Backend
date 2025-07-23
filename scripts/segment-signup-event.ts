import { Prisma, PrismaClient } from '@pronto-pilates/pronto-database';
import { Analytics } from '@segment/analytics-node';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName('Segment signup event script');

const prisma = new PrismaClient();
console.log('Prisma started');

console.log('Init Segment...');
const analytics = new Analytics({
  writeKey: process.env.SEGMENT_WRITE_KEY,
});

type UserWithRelatedData = Prisma.UserGetPayload<{
  include: {
    subscription: {
      include: {
        chargebee: true;
        studio: true;
      };
    };
    country: true;
  };
}>;

const track = async (event: string, userId: string, properties: any = {}) => {
  try {
    analytics.track({
      event,
      userId,
      properties,
      timestamp: properties?.sign_up_date ?? new Date(),
    });

    console.log(`Segment: User ${userId} tracked signup event successful.`);
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
  }
};

const getEventMetrics = (user: UserWithRelatedData) => {
  return {
    sign_up_date: user.created_at,
    studio_id: user.subscription?.studio_id ?? null,
    studio: user.subscription?.studio?.name ?? null,
    plan: user.subscription?.chargebee?.name ?? null,
    plan_cadence: user.subscription?.billing_period ?? null,
    all_access: user.subscription?.all_access ?? null,
    subscription_create_date: user.subscription?.created_at ?? null,
    membership_start_date: user.subscription?.created_at ?? null, // For backfilling signup, created_at is more accurate
    country: user.country.name,
  };
};

async function main() {
  console.log('Getting all users...');
  const allUsers: UserWithRelatedData[] = await prisma.user.findMany({
    include: {
      subscription: {
        include: {
          chargebee: true,
          studio: true,
        },
      },
      country: true,
    },
  });

  console.log('Tracking Segment events...');
  // Process 10 users at a time
  await batchPromises(
    10,
    allUsers,
    async (userWithSub: UserWithRelatedData) => {
      try {
        // Get user traits
        const userTraits = getEventMetrics(userWithSub);

        // Try to identify
        await track('SIGNUP', userWithSub.id, userTraits);
      } catch (error) {
        console.log(
          `Error during track. User: ${userWithSub.id} : ${userWithSub.email}`,
        );
        return;
      }
    },
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
    await Sentry.close(1000);

    console.log('Close Sentry');
    console.log('Prisma disconnected');
    console.log('End Script');
  })
  .catch(async (e) => {
    console.error(e);
    Sentry.captureException(e);

    await prisma.$disconnect();

    await Sentry.close(1000);

    console.log('Close Sentry');
    console.log('Prisma disconnected');
    console.log('End Script');

    process.exit(1);
  });
