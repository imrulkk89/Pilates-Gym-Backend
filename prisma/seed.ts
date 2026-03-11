import {
  Country,
  HomeStudio,
  PrismaClient,
  State,
  Survey,
} from '@prisma/client';
import { ChargeBee } from 'chargebee-typescript';
import {
  surveyOptions,
  states,
  towns,
  studios,
  makeUser,
  makeSubscription,
  makeInvoice,
  createTransaction,
  createKisiMember,
  createAdmin,
  createClassTypes,
  createSchedule,
} from './seeds';
import chargebeeSync from '../helpers/chargebee-sync';

const chargebee = new ChargeBee();
chargebee.configure({
  site: process.env.CHARGEBEE_SITE,
  api_key: process.env.CHARGEBEE_API_KEY,
});

const prisma = new PrismaClient();

const main = async () => {
  console.log('Seeding...');

  const australia = {
    name: 'Australia',
    country_code: 'AU',
    currency: 'AUD',
    require_billing_address: false,
    language: 'en-AU',
    date_format: 'DD/MM/YYYY',
    time_format: '12-hour',
    regional_urls: {
      support_email: 'support-au@prontopilates.com',
    },
  };

  const country: Country = await prisma.country.upsert({
    where: { name: australia.name },
    update: australia,
    create: australia,
  });
  console.log('Created Country', { country_id: country.id });

  // Sync Chargebee
  await chargebeeSync(chargebee, country, prisma);
  console.log('Synced Chargebee');

  const allStates = states(country.id);

  await prisma.state.createMany({
    data: allStates,
    skipDuplicates: true,
  });
  console.log('Created States');

  const createdStates: State[] = await prisma.state.findMany();

  const allTowns = towns(createdStates, country.id);

  await prisma.town.createMany({
    data: allTowns,
  });
  console.log('Created Towns');

  const allStudios = studios(createdStates, country.id);

  // We use create and Promise.all to create nested booking_settings
  await Promise.all(
    allStudios.map(async (studio: any) => {
      await prisma.homeStudio.create({
        data: studio,
      });
    }),
  );
  console.log('Created Studios');
  const createdStudio: HomeStudio = await prisma.homeStudio.findFirst();

  await prisma.survey.createMany({ data: surveyOptions });
  console.log('Created Surveys');
  const createdSurvey: Survey = await prisma.survey.findFirst();

  // Check if creating user
  const shouldCreateUser = process.env.SEED_USER === 'true';

  if (shouldCreateUser) {
    // Create chargebee customer
    const { customer, card } = await chargebee.customer
      .create({
        first_name: 'John',
        last_name: 'Smith',
        email: 'johnsmith@gmail.com',
        card: {
          number: '4242424242424242',
          expiry_month: 10,
          expiry_year: 29,
          cvv: '123',
        },
        billing_address: {
          first_name: 'John',
          last_name: 'Smith',
          line1: '123, Test Street, Test City, Testopia',
        },
      })
      .request();

    const user = await makeUser(country.id, customer, card);

    const createdUser = await prisma.user.create({
      data: user,
    });
    console.log('Created User');

    // Create Kisi account
    await createKisiMember(createdUser.id, prisma);
    console.log('Created Kisi Member');

    // Create subscription
    const price_ids = ['Casual-Plan-AUD-Monthly'];
    const chargebeeItem = 'Casual-Plan';

    const { subscription, invoice } = await chargebee.subscription
      .create_with_items(user.chargebee_id, {
        subscription_items: [{ item_price_id: price_ids[0] }],
        coupon_ids: [],
      })
      .request();

    const createdSubscription = await makeSubscription(
      createdUser,
      subscription,
      chargebeeItem,
      price_ids,
      createdStudio.id,
      createdSurvey.id,
    );

    await prisma.subscription.create({
      data: createdSubscription,
    });
    console.log('Created Subscription');

    // Create invoice
    const createdInvoice = await makeInvoice(
      createdUser,
      invoice,
      createdSubscription,
      price_ids,
      card,
    );

    await prisma.invoice.create({ data: createdInvoice });
    console.log('Created Invoice');

    for (const transaction of invoice.linked_payments) {
      await createTransaction(
        createdInvoice.chargebee_id,
        invoice,
        transaction,
        prisma,
      );
    }
    console.log('Created Transaction');
  }

  // Create admin
  await createAdmin(prisma);
  console.log('Created Admin User');

  // Create class types
  await createClassTypes(prisma);
  console.log('Created Class Types');

  // Create schedule template and studio schedules
  await createSchedule(prisma);
  console.log('Created Ongoing Schedules');

  console.log('Seeding done!');
};

main()
  .catch((e) => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
