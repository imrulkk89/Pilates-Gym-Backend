import { PrismaClient } from '@pronto-pilates/pronto-database';

const classTypes = [
  {
    name: 'Foundation',
    description: `Suitable for clients with mixed-level ability.\n\nThis is the ideal class for beginners once they have done their Orientation class.`,
    image_url:
      'https://lh3.googleusercontent.com/d/1y3ZeDNeB6Kud5GdPmiyeORvAir01tRjU',
  },
  {
    name: 'Open',
    description: `Suitable for clients with mixed-level ability.\n\nThese classes are more challenging than the Foundation classes.`,
    image_url:
      'https://lh3.googleusercontent.com/d/1UTMsrTft288-R9SFPyFLmw2YKuznPamN',
  },
  {
    name: 'Orientation',
    description: `This class is for Pilates reformer beginners!\n\nYou’ll learn about the equipment and practice a few basic moves ahead of booking Foundation classes.`,
    image_url:
      'https://lh3.googleusercontent.com/d/1ftbC05GahXZXXVNswwFkmF-zZk_zls-N',
  },
  {
    name: 'Stretch',
    description: `A class to enhance your flexibility, mobility and overall well-being.\n\nEnjoy a class that is ideal for mental relaxation and stress relief.`,
    image_url:
      'https://lh3.googleusercontent.com/d/1HFJmoE7DYWVQXNMVzQPs6mlaavV-3VGa',
  },
];

export default async function createClassTypes(prisma: PrismaClient) {
  const classTypesCreated = await prisma.classType.createMany({
    data: classTypes,
  });

  console.log(classTypesCreated);
}
