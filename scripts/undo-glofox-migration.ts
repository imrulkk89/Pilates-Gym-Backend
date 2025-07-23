import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName('Undo Glofox Migration Script');

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  // Delete all subscriptions
  const deletedSubscriptionCount = await prisma.subscription.deleteMany({
    where: {
      chargebee_id: { not: { startsWith: 'BT' } },
    },
  });
  console.log(
    `Successfully deleted ${deletedSubscriptionCount.count} Subscriptions.`,
  );

  // Delete all Users
  const deletedUsersCount = await prisma.user.deleteMany({
    where: {
      chargebee_id: { not: { startsWith: 'BT' } },
    },
  });
  console.log(`Successfully deleted ${deletedUsersCount.count} users.`);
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
