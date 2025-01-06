import { PrismaClient } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  tracesSampleRate: 1.0,
});

Sentry.getCurrentScope().setTransactionName('Add class type script');

const prisma = new PrismaClient();
console.log('Prisma started');

async function main() {
  const allClassTypes = await prisma.classType.findMany();

  const isFound = allClassTypes.find(
    (classType) => classType.name === 'Restore',
  );

  if (isFound) {
    console.log('Restore class type already exists');
    return;
  }

  const classType = await prisma.classType.create({
    data: {
      name: 'Restore',
      description: 'Restore class',
      image_url: '',
    },
  });

  console.log('Class Type created:', classType);
}

main()
  .then(async () => {
    await prisma.$disconnect();
    await Sentry.close(1000);

    console.log('Close Sentry');
    console.log('Prisma disconnected');
    console.log('End Script');
  })
  .catch(async (error) => {
    console.error(error);
    Sentry.captureException(error);

    await prisma.$disconnect();

    await Sentry.close(1000);

    console.log('Close Sentry');
    console.log('Prisma disconnected');
    console.log('End Script');

    process.exit(1);
  });
