import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  tracesSampleRate: 1.0,
});

Sentry.getCurrentScope().setTransactionName(
  'Remove cancelled user scheduled changes script',
);

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  const allSubscriptions = await prisma.subscription.findMany({
    where: {
      status: 'canceled',
      scheduled_changes: {
        some: {},
      },
    },
    include: { scheduled_changes: true },
  });

  type SubscriptionWithChangesType = (typeof allSubscriptions)[0];

  await batchPromises(
    10,
    allSubscriptions,
    async (subscription: SubscriptionWithChangesType) => {
      console.log(`Deleting scheduled changes for Sub ID: ${subscription.id}`);

      try {
        const scheduledChangeIds = subscription.scheduled_changes.map(
          (scheduledChange) => scheduledChange.id,
        );

        await prisma.scheduledSubscriptionChange.deleteMany({
          where: {
            id: { in: scheduledChangeIds },
          },
        });
      } catch (error) {
        console.log(
          `Error deleting scheduled changes. Subscription: ${subscription.id}`,
        );
        return;
      }
    },
  );

  console.log('Script complete');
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
