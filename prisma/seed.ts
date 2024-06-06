import { Country, PrismaClient, State } from '@prisma/client';
import { surveyOptions, states, towns, studios } from './seeds';

const prisma = new PrismaClient();

const main = async () => {
  console.log('Seeding...');

  const australia = { name: 'Australia' };

  const country: Country = await prisma.country.upsert({
    where: australia,
    update: australia,
    create: australia,
  });

  const allStates = states(country.id);

  await prisma.state.createMany({
    data: allStates,
    skipDuplicates: true,
  });

  const createdStates: State[] = await prisma.state.findMany();

  const allTowns = towns(createdStates, country.id);

  await prisma.town.createMany({
    data: allTowns,
  });

  const allStudios = studios(createdStates, country.id);

  // We use create and Promise.all to create nested booking_settings
  await Promise.all(
    allStudios.map(async (studio: any) => {
      await prisma.homeStudio.create({
        data: studio,
      });
    }),
  );

  await prisma.survey.createMany({ data: surveyOptions });

  console.log('Seeding done!');
};

main()
  .catch((e) => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
