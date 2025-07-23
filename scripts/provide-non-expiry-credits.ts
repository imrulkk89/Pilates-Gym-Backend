import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  tracesSampleRate: 1.0,
});

Sentry.getCurrentScope().setTransactionName(
  'Provide non expiry credits script',
);

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  const studios = await prisma.homeStudio.findMany({
    where: { name: { in: ['East Fremantle'] } },
  });

  const selectedStudioUsers = await prisma.user.findMany({
    where: {
      subscription: {
        status: {
          in: [
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.PAUSED,
            SubscriptionStatus.SCHEDULED_CANCEL,
            SubscriptionStatus.NON_RENEWING,
          ],
        },
        studio_id: { in: studios.map((studio) => studio.id) },
      },
      deleted_at: null,
    },
  });

  type UserType = (typeof selectedStudioUsers)[0];

  await batchPromises(10, selectedStudioUsers, async (user: UserType) => {
    console.log(`Adding non expiry credits for user ID: ${user.id}`);

    try {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          non_expiring_credits: { increment: 3 },
        },
      });
    } catch (error) {
      console.log(`Error adding non expiry credits. User: ${user.id}`);
      return;
    }
  });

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
