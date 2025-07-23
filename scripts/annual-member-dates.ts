import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  tracesSampleRate: 1.0,
});

Sentry.getCurrentScope().setTransactionName('Annual Member Dates script');

const prisma = new PrismaClient();
console.log('Prisma started');

const affectedUsers = [
  {
    email: 'angela.seneca@gmail.com',
    start_date: '2024-09-09 7:54:00',
    end_date: '2024-10-09 7:54:00',
  },
  {
    email: 'annabelle.warden@icloud.com',
    start_date: '2024-09-16 9:11:00',
    end_date: '2024-10-16 9:11:00',
  },
  {
    email: 'annavrensburg@gmail.com',
    start_date: '2024-08-29 1:58:00',
    end_date: '2024-09-29 1:58:00',
  },
  {
    email: 'annebuckman@hotmail.com',
    start_date: '2024-09-20 6:20:08',
    end_date: '2024-10-20 6:20:08',
  },
  {
    email: 'arthurathena@hotmail.com',
    start_date: '2024-09-14 2:57:00',
    end_date: '2024-10-14 2:57:00',
  },
  {
    email: 'athenaamey@gmail.com',
    start_date: '2024-09-05 11:27:00',
    end_date: '2024-10-05 11:27:00',
  },
  {
    email: 'the.rotapels@gmail.com',
    start_date: '2024-09-26 8:27:00',
    end_date: '2024-10-26 8:27:00',
  },
  {
    email: 'elizadunow56@gmail.com',
    start_date: '2024-09-12 5:55:00',
    end_date: '2024-10-12 5:55:00',
  },
  {
    email: 'jaquelineluong@hotmail.com',
    start_date: '2024-09-21 7:48:00',
    end_date: '2024-10-21 7:48:00',
  },
  {
    email: 'joplace@bigpond.com',
    start_date: '2024-08-30 16:02:00',
    end_date: '2024-09-30 16:02:00',
  },
  {
    email: 'Koyukisakuragi@hotmail.com',
    start_date: '2024-09-02 0:00:00',
    end_date: '2024-10-02 0:00:00',
  },
  {
    email: 'liana.b.tait@gmail.com',
    start_date: '2024-09-18 8:38:33',
    end_date: '2024-10-18 8:38:33',
  },
  {
    email: 'liss35fa@gmail.com',
    start_date: '2024-09-23 6:28:00',
    end_date: '2024-10-23 6:28:00',
  },
  {
    email: 'liss35fa1@gmail.com',
    start_date: '2024-09-21 7:46:07',
    end_date: '2024-10-21 7:46:07',
  },
  {
    email: 'lucindajayrob@gmail.com',
    start_date: '2024-09-12 5:38:00',
    end_date: '2024-10-12 5:38:00',
  },
  {
    email: 'marianne02@bigpond.com',
    start_date: '2024-09-17 10:11:00',
    end_date: '2024-10-17 10:11:00',
  },
  {
    email: 'natasha_derozario@y7mail.com',
    start_date: '2024-09-22 3:10:00',
    end_date: '2024-10-22 3:10:00',
  },
  {
    email: 'nicolaguysilver@gmail.com',
    start_date: '2024-09-27 3:05:57',
    end_date: '2024-10-27 3:05:57',
  },
  {
    email: 'olivialadd4@gmail.com',
    start_date: '2024-09-12 5:38:00',
    end_date: '2024-10-12 5:38:00',
  },
  {
    email: 'paulwoodwrites@gmail.com',
    start_date: '2024-09-10 4:58:00',
    end_date: '2024-10-10 4:58:00',
  },
  {
    email: 'plambert050606@gmail.com',
    start_date: '2024-09-20 7:08:27',
    end_date: '2024-10-20 7:08:27',
  },
  {
    email: 'powers@penrhos.wa.edu.au',
    start_date: '2024-09-22 0:00:00',
    end_date: '2024-10-22 0:00:00',
  },
  {
    email: 'rosiebm91@hotmail.com',
    start_date: '2024-09-14 4:36:40',
    end_date: '2024-10-14 4:36:40',
  },
  {
    email: 'saramillenbach@hotmail.com',
    start_date: '2024-09-24 23:50:32',
    end_date: '2024-10-24 23:50:32',
  },
  {
    email: 'skeihani@hotmail.com',
    start_date: '2024-09-20 1:04:10',
    end_date: '2024-10-20 1:04:10',
  },
  {
    email: 'teresemariex@gmail.com',
    start_date: '2024-09-18 4:03:43',
    end_date: '2024-10-18 4:03:43',
  },
];

async function main() {
  const affectedEmails = affectedUsers.map((user) => user.email);

  const allAffectedMembers = await prisma.user.findMany({
    where: {
      email: { in: affectedEmails },
    },
    include: { subscription: true },
  });

  // Loop through affected members
  await Promise.all(
    allAffectedMembers.map(async (userWithSub) => {
      const userData = affectedUsers.find(
        (user) => user.email === userWithSub.email,
      );

      // Update subscription.start_date and end_date
      await prisma.subscription.update({
        where: { id: userWithSub.subscription.id },
        data: {
          start_date: new Date(userData.start_date),
          end_date: new Date(userData.end_date),
        },
      });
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
