import { PrismaClient } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import * as Papa from 'papaparse';
import { promises as fs } from 'fs';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName('DB State export script');

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  console.log('Processing...');
  const allSubs = await prisma.subscription.findMany({
    include: {
      user: true,
    },
  });

  const allCsvRows = [];

  // Loop through templates
  allSubs.map((sub) => {
    const csvData = {
      name: `${sub.user.first_name} ${sub.user.last_name}`,
      email: sub.user.email,
      subscription_id: sub.chargebee_id,
      user_id: sub.user.chargebee_id,
      plan: sub.item,
      roaming: !!sub.all_access,
      coupon: sub.coupon,
      next_billing_date: sub.next_billing_date.toISOString(),
    };

    allCsvRows.push(csvData);
  });

  console.log('Writing DB State CSV');
  const csv = Papa.unparse(allCsvRows);
  await fs.writeFile('./db-state.csv', csv);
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
