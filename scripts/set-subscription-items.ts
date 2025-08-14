/*
import {
  PriceType,
  Prisma,
  PrismaClient,
} from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENV,

  tracesSampleRate: 1.0,
});

Sentry.getCurrentScope().setTransactionName(
  'Set Subscription Items and Plan Sets script',
);

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  // Get all ChargebeeItems (i.e. prices) that are v1
  const allPrices = await prisma.chargebeeItem.findMany({
    where: { price_version: 1 },
  });

  const australia = await prisma.country.findUnique({
    where: { name: 'Australia' },
  });

  // Create new PlanSet - 'Prices-2024'
  // Assign all v1 prices to that plan set
  const planSetName = 'Prices-2024';

  const planSet = await prisma.planSet.upsert({
    where: { name: planSetName },
    create: {
      name: planSetName,
      country_id: australia.id,
      plan_set_prices: {
        createMany: {
          data: allPrices.map((price) => ({
            price_id: price.id,
          })),
        },
      },
    },
    update: {
      name: planSetName,
    },
  });
  console.log(`Created Plan Set: ${planSet.name} - ${planSet.id}`);

  // Assign that plan set to all studios `plan_set_id` field
  await prisma.homeStudio.updateMany({
    data: { plan_set_id: planSet.id },
  });
  console.log('Updated Studio Plan Set IDs');

  // Find subscriptions all subscriptions
  const allSubscriptions = await prisma.subscription.findMany({
    include: {
      studio: true,
      chargebee: { include: { item_details: true } },
      scheduled_changes: { include: { chargebee_price: true } },
      subscription_items: true,
    },
  });

  console.log(`Found ${allSubscriptions.length} subscriptions`);

  type SubscriptionWithStudioType = (typeof allSubscriptions)[0];

  // Set subscription_items
  await batchPromises(
    10,
    allSubscriptions,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async (subscription: SubscriptionWithStudioType) => {
      // Check if `price_ids` exists - to account for old broken accounts
      // Check if subscription.chargebee.item_details exists?
      if (
        !subscription.price_ids ||
        subscription.price_ids.length === 0 ||
        !subscription.item
      ) {
        return;
      }

      // Check if subscription_items already has data
      if (subscription.subscription_items.length > 0) return;

      const subscriptionItems: Prisma.SubscriptionItemCreateManySubscriptionInput[] =
        [];

      // Update subscription_items table with ids from ChargebeeItem
      const planPriceId = subscription.price_ids.find(
        (p) => !p.includes('Roaming'),
      );
      const planPrice = allPrices.find(
        (price) => price.price_id === planPriceId,
      );

      subscriptionItems.push({
        price_id: planPrice.id,
        type: PriceType.PLAN,
      });

      const roamingPriceId = subscription.price_ids.find((p) =>
        p.includes('Roaming'),
      );

      if (roamingPriceId) {
        const roamingPrice = allPrices.find(
          (price) => price.price_id === roamingPriceId,
        );

        subscriptionItems.push({
          price_id: roamingPrice.id,
          type: PriceType.ADDON,
        });
      }

      // Script assumes that there are no users with `subscription_items` array
      await prisma.subscription.update({
        where: { id: subscription.id },
        data: {
          subscription_items: {
            createMany: {
              data: subscriptionItems,
            },
          },
        },
      });

      console.log(`Updated ${subscription.id}`);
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

*/
