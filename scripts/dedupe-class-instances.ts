import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import { setMilliseconds } from 'date-fns';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName('De-dupe class instances script');

const prisma = new PrismaClient();
console.log('Prisma started');

// For testing on single class
// const testClassInstanceIds = [];

async function main() {
  // Takes shape { start_date: [instance, instance] }
  const duplicateInstances = {};

  const allTemplates = await prisma.classTemplate.findMany({
    where: {
      // id: '', // To limit to one template
      class_instances: {
        some: {
          start_date: { gt: new Date() },
        },
      },
    },
    include: {
      class_instances: {
        include: { bookings: true },
      },
    },
  });

  // Loop through templates
  allTemplates.map((template) => {
    // Group duplicate class instances into an array
    template.class_instances.map((instance) => {
      // For testing on single class
      // if (!testClassInstanceIds.includes(instance.id)) {
      //   console.log('Skipping...');
      //   return;
      // }

      const truncatedDate = setMilliseconds(
        instance.start_date,
        0,
      ).toISOString();

      if (duplicateInstances[truncatedDate]) {
        // Add dupe
        duplicateInstances[truncatedDate].push(instance);
      } else {
        duplicateInstances[truncatedDate] = [instance];
      }
    });
  });

  // Sort duplicate array by "created_at"
  Object.keys(duplicateInstances).map((startDate) =>
    duplicateInstances[startDate].sort(
      (a: any, b: any) => a.created_at - b.created_at,
    ),
  );

  // Loop through dupes, re-assign bookings to earliest
  await Promise.all(
    Object.keys(duplicateInstances).map(async (startDate) => {
      // Skip if only 1 instance
      if (duplicateInstances[startDate].length < 2) {
        console.log('No dupes. Skipping...');
        return;
      }

      // Take first instance as "real" one
      const realInstance = duplicateInstances[startDate][0];

      await Promise.all(
        duplicateInstances[startDate].map(async (instance) => {
          if (instance.id !== realInstance.id) {
            // Re-assign bookings to "real" instance
            const allBookingIds = instance.bookings.map(
              (booking) => booking.id,
            );

            await prisma.booking.updateMany({
              where: {
                id: { in: allBookingIds },
              },
              data: {
                class_id: realInstance.id,
              },
            });
            console.log(
              `Bookings re-assigned from ${instance.id} to ${realInstance.id}`,
            );

            // Delete empty class instance
            await prisma.classInstance.delete({
              where: { id: instance.id },
            });
            console.log(`Class deleted: ${instance.id}`);
          }
        }),
      );
    }),
  );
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
