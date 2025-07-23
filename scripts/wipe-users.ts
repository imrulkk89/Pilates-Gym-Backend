import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName('Wipe all users script');

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  // Delete all transactions
  const deletedTransactionCount = await prisma.transaction.deleteMany({});
  console.log(
    `Successfully deleted ${deletedTransactionCount.count} Transactions.`,
  );

  // Delete all invoices
  const deletedInvoicesCount = await prisma.invoice.deleteMany({});
  console.log(`Successfully deleted ${deletedInvoicesCount.count} Invoices.`);

  // Delete all scheduled subscription changes
  const deletedSubscriptionChangeCount =
    await prisma.scheduledSubscriptionChange.deleteMany({});
  console.log(
    `Successfully deleted ${deletedSubscriptionChangeCount.count} scheduled Subscription changes.`,
  );

  // Delete all subscriptions
  const deletedSubscriptionCount = await prisma.subscription.deleteMany({});
  console.log(
    `Successfully deleted ${deletedSubscriptionCount.count} Subscriptions.`,
  );

  // Delete all Bookings
  const deletedBookingCount = await prisma.booking.deleteMany({});
  console.log(`Successfully deleted ${deletedBookingCount.count} Bookings.`);

  // Delete all Credits
  const deletedCreditsCount = await prisma.creditHistory.deleteMany({});
  console.log(`Successfully deleted ${deletedCreditsCount.count} Credits.`);

  // Delete all Activity
  const deletedActivityCount = await prisma.activity.deleteMany({});
  console.log(`Successfully deleted ${deletedActivityCount.count} Activity.`);

  // Delete all users
  const deletedUserCount = await prisma.user.deleteMany({});
  console.log(`Successfully deleted ${deletedUserCount.count} User.`);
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
