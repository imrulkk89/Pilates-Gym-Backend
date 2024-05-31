import { Country, PrismaClient, State, Town } from '@prisma/client';

const prisma = new PrismaClient();

const main = async () => {
  const isExist = {
    country: [],
  };

  isExist.country = await prisma.country.findMany();

  if (isExist.country.length) {
    return console.log('Country Exists!');
  }

  console.log('Seeding...');

  const country: Country = await prisma.country.create({
    data: {
      name: 'Australia',
    },
  });

  await prisma.state.createMany({
    data: [
      {
        name: 'New South Wales',
        postal: 'NSW',
        coordinates: null,
        country_id: country.id,
      },
      {
        name: 'Victoria',
        postal: 'VIC',
        coordinates: null,
        country_id: country.id,
      },
      {
        name: 'Queensland',
        postal: 'QLD',
        coordinates: null,
        country_id: country.id,
      },
      {
        name: 'Western Australia',
        postal: 'WA',
        coordinates: null,
        country_id: country.id,
      },
      {
        name: 'South Australia',
        postal: 'SA',
        coordinates: null,
        country_id: country.id,
      },
      {
        name: 'Tasmania',
        postal: 'TAS',
        coordinates: null,
        country_id: country.id,
      },
    ],
    skipDuplicates: true,
  });

  const states: State[] = await prisma.state.findMany();

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const NSW = states.find((state: State) => state.postal === 'NSW');
  const VIC = states.find((state: State) => state.postal === 'VIC');
  const QLD = states.find((state: State) => state.postal === 'QLD');
  const WA = states.find((state: State) => state.postal === 'WA');
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const SA = states.find((state: State) => state.postal === 'SA');
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const TAS = states.find((state: State) => state.postal === 'TAS');

  await prisma.town.createMany({
    data: [
      {
        name: 'Applecross',
        coordinates: null,
        state_id: WA.id,
        country_id: country.id,
      },
      {
        name: 'Cottesloe',
        coordinates: null,
        state_id: WA.id,
        country_id: country.id,
      },
      {
        name: 'Claremont',
        coordinates: null,
        state_id: WA.id,
        country_id: country.id,
      },
      {
        name: 'Mount Lawley',
        coordinates: null,
        state_id: WA.id,
        country_id: country.id,
      },
      {
        name: 'Mount Gravatt',
        coordinates: null,
        state_id: QLD.id,
        country_id: country.id,
      },
      {
        name: 'North Lakes',
        coordinates: null,
        state_id: QLD.id,
        country_id: country.id,
      },
      {
        name: 'Richmond',
        coordinates: null,
        state_id: VIC.id,
        country_id: country.id,
      },
    ],
  });

  const towns: Town[] = await prisma.town.findMany();

  const applecross = towns.find((town: Town) => town.name === 'Applecross');
  const cottesloe = towns.find((town: Town) => town.name === 'Cottesloe');
  const claremont = towns.find((town: Town) => town.name === 'Claremont');
  const mountLawley = towns.find((town: Town) => town.name === 'Mount Lawley');
  const mountGravatt = towns.find(
    (town: Town) => town.name === 'Mount Gravatt',
  );
  const northLakes = towns.find((town: Town) => town.name === 'North Lakes');
  const richmond = towns.find((town: Town) => town.name === 'Richmond');

  await prisma.homeStudio.createMany({
    data: [
      {
        name: 'Applecross',
        email: 'admin@prontopilates.com',
        phone_number: '1300987933',
        address_1: null,
        address_2: null,
        seat: 10,
        occupied: 7,
        machine: 10,
        lat: null,
        long: null,
        isLaunched: true,
        isWaitlisted: false,
        city: applecross.name,
        state_id: WA.id,
        country_id: country.id,
        kisi_group_id: '380366', // All-access group on Kisi Staging
        cms_page_slug: 'wa/applecross/',
      },
      {
        name: 'Cottesloe',
        email: 'admin@prontopilates.com',
        phone_number: '1300987933',
        address_1: null,
        address_2: null,
        seat: 15,
        occupied: 8,
        machine: 15,
        lat: null,
        long: null,
        isLaunched: true,
        isWaitlisted: false,
        city: cottesloe.name,
        state_id: WA.id,
        country_id: country.id,
        kisi_group_id: '380263', // Cottesloe group on Kisi Staging
        cms_page_slug: 'wa/cottesloe/',
      },
      {
        name: 'Claremont',
        email: 'admin@prontopilates.com',
        phone_number: '1300987933',
        address_1: null,
        address_2: null,
        seat: 20,
        occupied: 12,
        machine: 12,
        lat: null,
        long: null,
        isLaunched: true,
        isWaitlisted: false,
        city: claremont.name,
        state_id: WA.id,
        country_id: country.id,
        kisi_group_id: '380371', // Claremont group on Kisi Staging
        cms_page_slug: 'wa/claremont/',
      },
      {
        name: 'Mount Lawley',
        email: 'admin@prontopilates.com',
        phone_number: '1300987933',
        address_1: null,
        address_2: null,
        seat: 30,
        occupied: 25,
        machine: 30,
        lat: null,
        long: null,
        isLaunched: true,
        isWaitlisted: false,
        city: mountLawley.name,
        state_id: WA.id,
        country_id: country.id,
        kisi_group_id: '380366', // All-access group on Kisi Staging
        cms_page_slug: 'wa/mount-lawley/',
      },
      {
        name: 'Mount Gravatt',
        email: 'admin@prontopilates.com',
        phone_number: '1300987933',
        address_1: null,
        address_2: null,
        seat: 20,
        occupied: 14,
        machine: 20,
        lat: null,
        long: null,
        isLaunched: true,
        isWaitlisted: false,
        city: mountGravatt.name,
        state_id: QLD.id,
        country_id: country.id,
        kisi_group_id: '380366', // All-access group on Kisi Staging
        cms_page_slug: 'qld/mt-gravatt/',
      },
      {
        name: 'North Lakes',
        email: 'admin@prontopilates.com',
        phone_number: '1300987933',
        address_1: null,
        address_2: null,
        seat: 30,
        occupied: 25,
        machine: 30,
        lat: null,
        long: null,
        isLaunched: true,
        isWaitlisted: false,
        city: northLakes.name,
        state_id: QLD.id,
        country_id: country.id,
        kisi_group_id: '380366', // All-access group on Kisi Staging
        cms_page_slug: 'qld/northlakes/',
      },
      {
        name: 'Richmond',
        email: 'admin@prontopilates.com',
        phone_number: '1300987933',
        address_1: null,
        address_2: null,
        seat: 30,
        occupied: 25,
        machine: 30,
        lat: null,
        long: null,
        isLaunched: true,
        isWaitlisted: false,
        city: richmond.name,
        state_id: VIC.id,
        country_id: country.id,
        kisi_group_id: '380366', // All-access group on Kisi Staging
        cms_page_slug: 'vic/richmond/',
      },
    ],
  });

  await prisma.survey.createMany({
    data: [
      { option: 'social_media', description: 'Social Media', enable: true },
      { option: 'google_search', description: 'Google Search', enable: true },
      { option: 'urban_list', description: 'The Urban List', enable: true },
      {
        option: 'referral',
        description: 'Referral (friend or family)',
        enable: true,
      },
      { option: 'studio_signage', description: 'Studio Signage', enable: true },
      { option: 'other', description: 'Other', enable: true },
    ],
  });

  console.log('Seeding done!');
};

main()
  .catch((e) => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
