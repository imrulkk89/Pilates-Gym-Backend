import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';
import { subDays } from 'date-fns';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  tracesSampleRate: 1.0,
});

Sentry.getCurrentScope().setTransactionName('Set Credit Dates script');

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  const allSubscriptions = await prisma.subscription.findMany({
    include: { studio: true },
  });

  type SubscriptionWithStudioType = (typeof allSubscriptions)[0];

  await batchPromises(
    10,
    allSubscriptions,
    async (subscription: SubscriptionWithStudioType) => {
      console.log(`Setting credit dates for Sub ID: ${subscription.id}`);

      try {
        await prisma.subscription.update({
          where: { id: subscription.id },
          data: {
            credit_end_date: subDays(subscription.credit_end_date, 1),
          },
        });
      } catch (error) {
        console.log(
          `Error setting credit dates. Subscription: ${subscription.id}`,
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
