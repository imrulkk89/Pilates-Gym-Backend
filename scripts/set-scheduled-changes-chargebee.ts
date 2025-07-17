import { PrismaClient } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import Bottleneck from 'bottleneck';
import { ChargeBee } from 'chargebee-typescript';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName(
  'Set Scheduled Changes Chargebee Script',
);

const prisma = new PrismaClient();
console.log('Prisma started');

// Setup Chargebee
const chargebee = new ChargeBee();
chargebee.configure({
  site: process.env.CHARGEBEE_SITE,
  api_key: process.env.CHARGEBEE_API_KEY,
});

type ChargebeeSubscriptionItem = {
  item_price_id: string;
  quantity?: number;
  unit_price?: number;
};

const setScheduledChangesChargebee = async (
  subscriptionId: string, // chargebee_id
  subscriptionItems: ChargebeeSubscriptionItem[],
): Promise<any> => {
  const { subscription } = await chargebee.subscription
    .update_for_items(subscriptionId, {
      replace_items_list: true,
      end_of_term: true,
      subscription_items: subscriptionItems,
    })
    .request();

  return subscription;
};

const limiter = new Bottleneck({
  reservoir: 3000,
  reservoirRefreshAmount: 3000,
  reservoirRefreshInterval: 60 * 1000, // 1 minute
  maxConcurrent: 5,
});

const limitedSetScheduledChangesChargebee = limiter.wrap(
  setScheduledChangesChargebee,
);

async function main() {
  try {
    // Get all subscriptions with scheduled changes
    const subscriptions = await prisma.subscription.findMany({
      where: {
        scheduled_changes: {
          some: {},
        },
        status: {
          notIn: [SubscriptionStatus.CANCELED, SubscriptionStatus.PAUSED],
        },
        next_billing_date: {
          gte: new Date(),
        },
        // All annual plans on prod have broken scheduled changes with effective dates in the past
        billing_period: 'month',
      },
      include: {
        scheduled_changes: {
          include: {
            chargebee_price: true,
          },
        },
        user: true,
        subscription_items: {
          where: {
            removed_at: null,
          },
          include: {
            price: true,
          },
        },
      },
    });

    console.log(
      `Found ${subscriptions.length} subscriptions with scheduled changes`,
    );

    let successCount = 0;
    let errorCount = 0;

    for (const subscription of subscriptions) {
      console.log(
        `Setting scheduled changes for subscription ${subscription.id} for user ${subscription.user.email}`,
      );

      try {
        // Make an array of subscription items - should consist of:
        // - existing priceIDs for items that are not scheduled to change
        // - new priceIDs for items that are scheduled to change
        // - quantity for both types of items. Always 1
        // - unit_price for both types of items. Should be the price of the item

        const subscriptionItems: ChargebeeSubscriptionItem[] =
          subscription.subscription_items
            .map((item) => {
              // search for item in scheduled_changes using the old price ID
              const scheduledChange = subscription.scheduled_changes.find(
                (change) =>
                  // Previous Price rise script would have removed the old price,
                  // so we need to check the old item type instead
                  change.old_item === item.price.item ||
                  // Price Rise script created new subscription items, so ID no longer matches with
                  // the old price ID. So we need to check the old item type instead
                  (change.old_item === 'Roaming' && item.type === 'ADDON'),
              );

              if (scheduledChange) {
                // For a roaming downgrade, there is no new price, so return null
                if (!scheduledChange.new_price_id) return null;

                // if scheduled change is found, use the new price ID and price
                return {
                  item_price_id: scheduledChange.chargebee_price.price_id,
                  quantity: 1,
                  unit_price: scheduledChange.chargebee_price.price,
                };
              }

              // if scheduled change is not found, use the existing price ID and price
              return {
                item_price_id: item.price.price_id,
                quantity: 1,
                unit_price: item.price.price,
              };
            })
            .filter(Boolean);

        await limitedSetScheduledChangesChargebee(
          subscription.chargebee_id,
          subscriptionItems,
        );

        successCount++;
      } catch (e) {
        // Catch and log errors, but continue to the next subscription
        console.error(e);
        Sentry.captureException(e);
        errorCount++;
        continue;
      }
    }

    console.log(`Success: ${successCount}, Error: ${errorCount}`);
  } catch (e) {
    console.error(e);
    Sentry.captureException(e);
  }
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
