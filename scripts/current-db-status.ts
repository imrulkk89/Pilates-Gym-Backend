import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import { promises as fs } from 'fs';
import * as Papa from 'papaparse';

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
  const allUsers = await prisma.user.findMany({
    include: {
      subscription: {
        include: { studio: true },
      },
    },
  });

  const allCsvRows = [];

  // Loop through templates
  allUsers.map((user) => {
    const csvData = {
      name: `${user.first_name} ${user.last_name}`,
      email: user.email,
      subscription_id: user.subscription?.chargebee_id ?? '',
      user_id: user.chargebee_id,
      studio_id: user.subscription?.studio_id ?? '',
      studio: user.subscription?.studio?.name ?? '',
      plan: user.subscription?.item ?? '',
      roaming: !!(user.subscription?.all_access ?? ''),
      coupon: user.subscription?.coupon ?? '',
      next_billing_date:
        user.subscription?.next_billing_date?.toISOString() ?? '',
      membership_status: user.subscription?.status ?? '',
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
