import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import { ChargeBee } from 'chargebee-typescript';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName('Sync Chargebee Cards Script');

const prisma = new PrismaClient();
console.log('Prisma started');

// Setup Chargebee
const chargebee = new ChargeBee();
chargebee.configure({
  site: process.env.CHARGEBEE_SITE,
  api_key: process.env.CHARGEBEE_API_KEY,
});

async function delay(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function getAllChargebeeCards(
  nextOffset: any = null,
  recordsUpdated: number = 0,
): Promise<any> {
  const options: any = {
    limit: 100, // max
  };
  const allCards = [];

  if (nextOffset) options.offset = nextOffset;

  const cardList = await chargebee.payment_source
    .list({
      ...options,
      'status[is]': 'valid',
    })
    .request();

  const recordsFetched = recordsUpdated + cardList.list.length;
  console.log(`Fetched ${recordsFetched} cards`);

  allCards.push(cardList.list);

  if (cardList.next_offset) {
    // wait 1 second to avoid rate limits
    console.log('Waiting 1 second...');
    await delay(1000);
    // Get next pages and sync data
    const nextPage = await getAllChargebeeCards(
      cardList.next_offset,
      recordsFetched,
    );

    allCards.push(nextPage);
  }

  return allCards.flat();
}

async function main() {
  const allCards = await getAllChargebeeCards();
  console.log('Fetched all cards. Starting sync...');

  // Loop through cards
  await Promise.all(
    allCards.map(async ({ payment_source }) => {
      // Check if user (based on payment_source.customer_id) has a card already
      const user = await prisma.user.findUnique({
        where: { chargebee_id: payment_source.customer_id },
      });

      if (!user) {
        console.log('No user. Skipping card...');
        return;
      }

      if (user.masked_card_number) {
        console.log('User already has a card. Skipping...');
        return;
      }

      // If not, add one
      await prisma.user.update({
        where: { id: user.id },
        data: {
          masked_card_number: payment_source.card.masked_number,
          card_exp_month: payment_source.card.expiry_month,
          card_exp_year: payment_source.card.expiry_year,
          card_type: payment_source.card.brand,
        },
      });
      console.log('Updated user card details.');
    }),
  );

  console.log('All user cards updated.');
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
