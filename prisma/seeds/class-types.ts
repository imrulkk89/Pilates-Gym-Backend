// Run independently: npx ts-node prisma/seeds/class-types.ts
import { PrismaClient } from '@prisma/client';

const classLevels = ['Beginner', 'Intermediate', 'Advanced'] as const;

const classTypes = [
  {
    name: 'Orientation',
    classLevel: 'Beginner',
    description: `This class is for Pilates reformer beginners!\n\nYou’ll learn about the equipment and practice a few basic moves ahead of booking Foundation classes.`,
    image_url:
      'https://lh3.googleusercontent.com/d/10q2StvY93RItPYMIaJ2dfg-qt262VB6l',
  },
  {
    name: 'Foundation',
    classLevel: 'Beginner',
    description: `Suitable for clients with mixed-level ability.\n\nThis is the ideal class for beginners once they have done their Orientation class.`,
    image_url:
      'https://lh3.googleusercontent.com/d/1YxgkLSmuwlLNkl8Fxn-BJcnOSdVCHoBU',
  },
  {
    name: 'Open',
    classLevel: 'Intermediate',
    description: `Suitable for clients with mixed-level ability.\n\nThese classes are more challenging than the Foundation classes.`,
    image_url:
      'https://lh3.googleusercontent.com/d/1kqhMxW8nss4uLoWegvkSgarUtpw9PQGj',
  },
  {
    name: 'Restore',
    classLevel: 'Intermediate',
    description:
      'With a focus on gentle, low-impact movement, Restore is designed to support mobility, balance, and strength, making it great for older adults or anyone recovering from injury or time away from exercise. This class offers a supportive environment to rebuild confidence and move through daily life with greater ease.',
    image_url:
      'https://lh3.googleusercontent.com/d/1s240Mt_w_Bi0OsqSQTB8WsSJUftG18II',
  },
  {
    name: 'Stretch',
    classLevel: 'Advanced',
    description: `A class to enhance your flexibility, mobility and overall well-being.\n\nEnjoy a class that is ideal for mental relaxation and stress relief.`,
    image_url:
      'https://lh3.googleusercontent.com/d/1dVeDOIpgEv1Ku4fy2WlMBhLOkD6Mjdfj',
  },
] as const;

export default async function createClassTypes(prisma: PrismaClient) {
  const classLevelIdByName = new Map<string, string>();

  for (const classLevelName of classLevels) {
    const existingClassLevel = await prisma.classLevel.findFirst({
      where: { name: classLevelName },
      orderBy: { created_at: 'asc' },
    });

    const classLevel = existingClassLevel
      ? await prisma.classLevel.update({
          where: { id: existingClassLevel.id },
          data: { name: classLevelName },
        })
      : await prisma.classLevel.create({
          data: { name: classLevelName },
        });

    classLevelIdByName.set(classLevelName, classLevel.id);
  }

  for (const classType of classTypes) {
    const existingClassType = await prisma.classType.findFirst({
      where: { name: classType.name },
      orderBy: { created_at: 'asc' },
    });

    const classLevelId = classLevelIdByName.get(classType.classLevel);

    if (!classLevelId) {
      throw new Error(`Missing class level: ${classType.classLevel}`);
    }

    if (existingClassType) {
      await prisma.classType.update({
        where: { id: existingClassType.id },
        data: {
          name: classType.name,
          class_level_id: classLevelId,
          description: classType.description,
          image_url: classType.image_url,
        },
      });
      continue;
    }

    await prisma.classType.create({
      data: {
        name: classType.name,
        class_level_id: classLevelId,
        description: classType.description,
        image_url: classType.image_url,
      },
    });
  }

  console.log('Seeded class levels and class types');
}

if (require.main === module) {
  const prisma = new PrismaClient();

  void createClassTypes(prisma).finally(async () => {
    await prisma.$disconnect();
  });
}
