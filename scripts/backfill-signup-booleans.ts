import { PrismaClient } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { isBefore } from 'date-fns';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  tracesSampleRate: 1.0,
});

function recordError(error: Error, transactionName: string) {
  console.error(transactionName, error);

  Sentry.withScope((scope) => {
    scope.setTransactionName(transactionName);
    Sentry.captureException(error);
  });
}

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  const allSubscriptions = await prisma.subscription.findMany({
    include: {
      studio: {
        include: {
          capacity_settings: true,
        },
      },
      user: {
        include: {
          inviter: true,
        },
      },
    },
  });

  console.log(`Found ${allSubscriptions.length} subscriptions`);

  // All trial signups have an inviter
  const trialAtSignupSubs = allSubscriptions.filter(
    (subscription) => !!subscription?.user?.inviter,
  );

  // All future signups are before the launch date
  // All dates are in UTC, no zoning required
  const futureAtSignupSubs = allSubscriptions.filter((subscription) => {
    // Older studios may not have a launch date
    // Some older, broken subscriptions may not have a studio
    const launchDate = subscription?.studio?.capacity_settings?.launch_date;
    if (!launchDate) return false;

    return isBefore(subscription.created_at, launchDate);
  });

  console.log(
    `Found ${trialAtSignupSubs.length} trial at signup subscriptions`,
  );
  console.log(
    `Found ${futureAtSignupSubs.length} future at signup subscriptions`,
  );

  // Prisma batch updates are automatically transactional
  // https://www.prisma.io/docs/orm/prisma-client/queries/transactions#bulk-operations
  if (trialAtSignupSubs.length > 0) {
    try {
      const trialAtSignupUpdate = await prisma.subscription.updateMany({
        where: {
          id: { in: trialAtSignupSubs.map((subscription) => subscription.id) },
        },
        data: { trial_at_signup: true },
      });

      console.log(
        `Updated ${trialAtSignupUpdate?.count} trial at signup subscriptions`,
      );
    } catch (error) {
      recordError(error, 'Backfill Signup Booleans script - Trial At Signup');
      return;
    }
  } else {
    console.log('No trial at signup subscriptions to update');
  }

  if (futureAtSignupSubs.length > 0) {
    try {
      const futureAtSignupUpdate = await prisma.subscription.updateMany({
        where: {
          id: { in: futureAtSignupSubs.map((subscription) => subscription.id) },
        },
        data: { future_at_signup: true },
      });

      console.log(
        `Updated ${futureAtSignupUpdate?.count} future at signup subscriptions`,
      );
    } catch (error) {
      recordError(error, 'Backfill Signup Booleans script - Future At Signup');
      return;
    }
  } else {
    console.log('No future at signup subscriptions to update');
  }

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
    recordError(e, 'Backfill Signup Booleans script');

    await prisma.$disconnect();

    await Sentry.close(1000);

    console.log('Close Sentry');
    console.log('Prisma disconnected');
    console.log('End Script');

    process.exit(1);
  });
