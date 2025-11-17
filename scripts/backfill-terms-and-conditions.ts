import { LegalDocumentType, PrismaClient } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';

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
  const BATCH_SIZE = 1000;
  let lastId: string | undefined = undefined;
  let totalCount = 0;

  while (true) {
    const users = await prisma.user.findMany({
      take: BATCH_SIZE,
      include: { country: true },
      ...(lastId && {
        skip: 1,
        cursor: { id: lastId },
      }),
      orderBy: { id: 'asc' },
    });

    if (users.length === 0) {
      break;
    }

    console.log(`Found ${users.length} users`);

    // Batch-load existing acceptances for all users in this batch
    const userIds = users.map((u) => u.id);
    const existingAcceptances = await prisma.documentAcceptance.findMany({
      where: {
        user_id: { in: userIds },
        type: LegalDocumentType.TERMS_CONDITIONS,
      },
      select: { user_id: true, accepted_at: true },
    });

    // Create a Set for fast lookup
    const existingAcceptanceKeys = new Set(
      existingAcceptances.map(
        (a) => `${a.user_id}_${a.accepted_at.getTime()}`,
      ),
    );

    // Process users here (e.g., backfill terms and conditions)
    const acceptancesToCreate: {
      user_id: string;
      type: LegalDocumentType;
      accepted_at: Date;
      details: string;
    }[] = [];

    for (const user of users) {
      console.log(`Processing user ${user.id}`);

      if (!user.country?.terms_url) {
        console.warn(`User ${user.id} has no country or terms_url, skipping`);
        continue;
      }

      const acceptanceKey = `${user.id}_${user.created_at.getTime()}`;
      if (existingAcceptanceKeys.has(acceptanceKey)) {
        console.log(`User ${user.id} already has acceptance record, skipping`);
        continue;
      }

      acceptancesToCreate.push({
        user_id: user.id,
        type: LegalDocumentType.TERMS_CONDITIONS,
        accepted_at: user.created_at,
        details: user.country.terms_url,
      });
    }

    if (acceptancesToCreate.length > 0) {
      await prisma.documentAcceptance.createMany({
        data: acceptancesToCreate,
        skipDuplicates: true,
      });
    }

    totalCount += users.length;
    lastId = users[users.length - 1].id;

    console.log(`Processed batch of ${users.length} users (total: ${totalCount})`);
  }

  console.log(`Finished processing ${totalCount} users`);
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
    recordError(e, 'Backfill Terms and Conditions script');
     await prisma.$disconnect();
     await Sentry.close(1000);

    console.log('Close Sentry');
    console.log('Prisma disconnected');
    console.log('End Script');

    process.exit(1);
  });
