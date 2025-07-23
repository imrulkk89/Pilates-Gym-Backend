import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import axios from 'axios';
import * as batchPromises from 'batch-promises';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName(
  'Script: Add Kisi members to groups',
);

const prisma = new PrismaClient();
console.log('Prisma started');

const delay = (ms: number) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
};

const kisiEndpoint = 'https://api.kisi.io';
const apiKey = process.env.KISI_API_KEY;
const kisiAllAccessGroupId = parseInt(process.env.KISI_ALL_ACCESS_GROUP_ID);
const kisiGroupsToSkip = [
  58633, // Kisi Installer group
  58634, // Pronto Team member group
];

const makeKisiRequest = async (
  endpoint: string = '',
  {
    method = 'GET',
    body = null,
    query = null,
  }: { method?: string; body?: any; query?: any } = {},
): Promise<any> => {
  let url = `${kisiEndpoint}/${endpoint}`;

  if (query) {
    Object.keys(query).map((key, index) => {
      if (index === 0) return (url += `?${key}=${query[key]}`);

      return (url += `&${key}=${query[key]}`);
    });
  }

  const options: any = {
    method,
    url,
    headers: {
      Authorization: `KISI-LOGIN ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  };

  if (body) options.data = body;

  try {
    const result = await axios.request(options);
    return result.data;
  } catch (error) {
    throw error;
  }
};

async function main() {
  // Get list of users with Kisi IDs
  const usersWithKisi = await prisma.user.findMany({
    where: {
      kisi_id: { not: null },
    },
    include: {
      subscription: {
        include: { studio: true },
      },
    },
  });

  // Batch to 1 user at a time, for rate limits
  await batchPromises(1, usersWithKisi, async (user: any) => {
    const kisi_user_id = user.kisi_id;

    // Skip users with no subscription
    if (!user.subscription) {
      console.log(`Skipping. User ${user.email} has no subscription`);
      return;
    }

    // Check that user exists on Kisi
    try {
      await makeKisiRequest(`users/${kisi_user_id}`);
    } catch (error) {
      console.log(`Skipping. No user exists with ID: ${kisi_user_id}`);
      return;
    }

    // Check if they are all_access
    const hasRoaming = !!user.subscription.all_access;

    // Get existing role_assignments
    const currentAssignments: any[] = await makeKisiRequest(
      `role_assignments`,
      {
        query: {
          user_id: kisi_user_id,
          scope: 'group',
          role_id: 'group_basic',
        },
      },
    );

    // Remove any existing groups, except kisiGroupsToSkip
    if (currentAssignments.length > 0) {
      // Batch to 2 API calls at a time for rate limits
      await batchPromises(2, currentAssignments, async (assignment: any) => {
        // Remove from group, if not kisiGroupsToSkip
        if (kisiGroupsToSkip.includes(assignment.group_id)) {
          console.log('Skipping deletion of internal group');
          return;
        }

        await makeKisiRequest(`role_assignments/${assignment.id}`, {
          method: 'DELETE',
        });

        console.log('Roles deleted. Waiting 1 second...');
        await delay(1000);
      });
    }

    // Add new groups, based on all_access or Studio
    const options: {
      user_id: number;
      role_id: string;
      group_id: number;
      notify: boolean;
    } = {
      user_id: kisi_user_id,
      role_id: 'group_basic',
      group_id: parseInt(user.subscription.studio.kisi_group_id),
      notify: false,
    };

    if (hasRoaming) options.group_id = kisiAllAccessGroupId;

    try {
      await makeKisiRequest('role_assignments', {
        method: 'POST',
        body: {
          role_assignment: options,
        },
      });
      console.log('Role added.');
    } catch (error) {
      Sentry.captureException(error);
    }

    console.log('Waiting 1 second...');
    await delay(1000);
  });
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
