import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';
import { differenceInSeconds, endOfDay, subDays } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  tracesSampleRate: 1.0,
});

Sentry.getCurrentScope().setTransactionName(
  'Set Credit End Dates For Feb 28th script',
);

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  // Find subscriptions where
  // date diff between credit_end_date and NBD > 1 day
  const allSubscriptions = await prisma.subscription.findMany({
    where: {
      billing_period: 'month',
      user: { deleted_at: null },
      status: { not: { equals: SubscriptionStatus.CANCELED } },
      start_date: {
        gte: new Date('2025-02-28T13:00:00Z'),
        lte: new Date('2025-02-28T16:00:00Z'),
      },
    },
    include: { studio: true },
  });

  console.log('Subscriptions found:', allSubscriptions.length);

  type SubscriptionWithStudioType = (typeof allSubscriptions)[0];

  // Reset credit_end_date to be endOfDay(NBD - 1 day) in Studio time
  await batchPromises(
    10,
    allSubscriptions,
    async (subscription: SubscriptionWithStudioType) => {
      const dateDiff = differenceInSeconds(
        subscription.next_billing_date,
        subscription.credit_end_date,
      );

      // Check for differences in either direction
      if (Math.abs(dateDiff) > 1) {
        console.log(
          `Setting credit dates for Sub ID: ${subscription.id}. Date diff: ${dateDiff}`,
        );

        const timezone = subscription.studio.timezone;

        const zonedNextBillingDate = toZonedTime(
          subscription.next_billing_date,
          timezone,
        );

        const newCreditEndDate = endOfDay(subDays(zonedNextBillingDate, 1));

        try {
          await prisma.subscription.update({
            where: { id: subscription.id },
            data: {
              credit_end_date: fromZonedTime(newCreditEndDate, timezone),
            },
          });
        } catch (error) {
          console.log(
            `Error setting credit dates. Subscription: ${subscription.id}`,
          );
          return;
        }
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
