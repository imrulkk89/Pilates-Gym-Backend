import { PrismaClient } from '@pronto-pilates/pronto-database';
import * as Sentry from '@sentry/nestjs';
import * as argon2 from 'argon2';
import axios from 'axios';
import * as Papa from 'papaparse';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.CURRENT_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName('Glofox Migration Script');

const prisma = new PrismaClient();
console.log('Prisma started');

const SubscriptionStatus = {
  ACTIVE: 'active',
  OVERDUE: 'active', // ignoring as per Patricks comment and marking as active
  PAUSED: 'paused',
  'Non-Renewing': 'scheduled_cancel',
};

const creditMapping = {
  'Casual-Plan-AUD-Monthly': 5,
  'Lifestyle-Plan-AUD-Monthly': 11,
  'Enthusiast-Plan-AUD-Monthly': 30,
  'Off-Peak-Plan-AUD-Monthly': 11,
};

const fetchAndParse = async (url: string): Promise<any[]> => {
  let data = [];
  // Fetch CSV from URL
  try {
    const response = await axios({
      url,
      method: 'GET',
      responseType: 'blob', // important
    });

    // Parse file into object
    Papa.parse(response.data, {
      header: true,
      skipEmptyLines: true,
      complete(results) {
        data = results.data;
      },
    });
  } catch (error) {
    throw error;
  }

  return data;
};

const createUsers = async (country) => {
  const userCSV: any[] = await fetchAndParse(process.env.USER_CSV_URL);

  const tempPassword = process.env.TEMP_PASSWORD;
  const hashedPassword = await argon2.hash(tempPassword);

  const users = await Promise.all(
    userCSV.map(async (row) => ({
      chargebee_id: row.user_id,
      first_name: row.first_name,
      last_name: row.last_name,
      phone: row.phone ? row.phone : null,
      email: row.email,
      password: hashedPassword,
      birth_date: new Date(row.birth_date),
      marketing_email: row.marketing_email === 'TRUE',
      marketing_sms: row.marketing_sms === 'TRUE',
      kisi_id: row.kisi_id ? parseInt(row.kisi_id) : null,
      non_expiring_credits: row.non_expiry_credits
        ? parseInt(row.non_expiry_credits)
        : 0,
      billing_address: { country: 'AU' },
      country_id: country.id,
    })),
  );

  try {
    return await prisma.user.createMany({
      data: users,
    });
  } catch (error) {
    throw error;
  }
};

const updateUserCredits = async () => {
  await Promise.all(
    Object.keys(creditMapping).map(async (plan) => {
      const updateCount = await prisma.user.updateMany({
        where: {
          subscription: { price_ids: { has: plan } },
        },
        data: {
          regular_credits: creditMapping[plan],
        },
      });

      console.log(
        `Successfully updated ${updateCount.count} users with ${plan} for credits`,
      );
    }),
  );
};

const createSubscriptions = async (surveyId: string) => {
  const subscriptionCSV: any[] = await fetchAndParse(
    process.env.SUBSCRIPTION_CSV_URL,
  );

  const subscriptions = await Promise.all(
    subscriptionCSV.map(async (row) => {
      const user = await prisma.user.findUnique({
        where: { chargebee_id: row['customer[id]'] },
      });

      let all_access: string | null = null;

      if (
        row['subscription_items[item_price_id][0]'].includes('Enthusiast-Plan')
      ) {
        all_access = 'included';
      }

      if (row['subscription_items[item_price_id][1]']) {
        all_access = 'purchased';
      }

      const price_ids = [row['subscription_items[item_price_id][0]']];
      if (row['subscription_items[item_price_id][1]']) {
        price_ids.push(row['subscription_items[item_price_id][1]']);
      }

      // Date are provided as UTC Timestamps, so we need to:
      // Parse to Int and multiply by 1000
      return {
        chargebee_id: row['subscription[id]'],
        survey_id: surveyId,
        studio_id: row.studio_id,
        user_id: user.id,
        item: row['subscription_items[item_price_id][0]'].split('-AUD')[0],
        price_ids,
        all_access,
        status: SubscriptionStatus[row['subscription[status]']],
        start_date: new Date(
          parseInt(row['subscription[current_term_start]']) * 1000,
        ),
        end_date: new Date(
          parseInt(row['subscription[current_term_end]']) * 1000,
        ),
        pause_date: row['subscription[pause_date]']
          ? new Date(parseInt(row['subscription[pause_date]']) * 1000)
          : null,
        resume_date: row['subscription[resume_date]']
          ? new Date(parseInt(row['subscription[resume_date]']) * 1000)
          : null,
        next_billing_date: new Date(
          parseInt(row['subscription[current_term_end]']) * 1000,
        ),
        billing_period: 'month',
        created_at: new Date(parseInt(row['subscription[started_at]']) * 1000),
      };
    }),
  );

  try {
    return await prisma.subscription.createMany({
      data: subscriptions,
    });
  } catch (error) {
    throw error;
  }
};

async function main() {
  // Get Country
  const country = await prisma.country.findUnique({
    where: { name: 'Australia' },
  });
  // Get Survey for creating subscriptions
  const survey = await prisma.survey.findFirst({
    where: { option: 'other' },
  });

  // Create Users from CSV
  const users = await createUsers(country);
  console.log(`Successfully created ${users.count} users`);

  // Create Subscriptions from CSV
  const subscriptions = await createSubscriptions(survey.id);
  console.log(`Successfully created ${subscriptions.count} subscriptions`);

  // Update users with regular_credits, based on plan
  await updateUserCredits();
  console.log('Successfully updated user credits');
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
