// Run independently: npx ts-node prisma/seeds/schedule.ts
import { PrismaClient } from '@prisma/client';
import ongoingScheduleData from './schedule-data';

function formatScheduleDateLabel(date: Date): string {
  return date.toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default async function createSchedule(prisma: PrismaClient) {
  const [classTypes, adminUser, studios] = await Promise.all([
    prisma.classType.findMany({
      select: { id: true, name: true },
    }),
    prisma.adminUser.findFirst({
      orderBy: { created_at: 'asc' },
      select: { id: true },
    }),
    prisma.homeStudio.findMany({
      select: { id: true },
    }),
  ]);

  if (!adminUser) {
    throw new Error(
      'No admin user found. Seed admin user before schedule seed.',
    );
  }

  if (studios.length === 0) {
    throw new Error('No studios found. Seed studios before schedule seed.');
  }

  const classTypeIdByName = new Map(
    classTypes.map((classType) => [classType.name, classType.id]),
  );

  const today = new Date();
  const dayOfWeek = today.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - daysSinceMonday - 14);
  startDate.setHours(12, 0, 0, 0);

  const baseScheduleName = `Ongoing Schedule ${formatScheduleDateLabel(startDate)}`;
  const existingTemplatesWithSamePrefix =
    await prisma.scheduleTemplate.findMany({
      where: { name: { startsWith: baseScheduleName } },
      select: { name: true },
    });
  const scheduleName =
    existingTemplatesWithSamePrefix.length === 0
      ? baseScheduleName
      : `${baseScheduleName} (${existingTemplatesWithSamePrefix.length + 1})`;

  await prisma.scheduleTemplate.updateMany({
    where: { is_default: true },
    data: { is_default: false },
  });

  const scheduleTemplate = await prisma.scheduleTemplate.create({
    data: {
      name: scheduleName,
      created_by_id: adminUser.id,
      is_default: true,
      is_applied_to_studio: true,
    },
  });

  const scheduleTemplateClassesData = ongoingScheduleData.map((entry) => {
    const classTypeId = classTypeIdByName.get(entry.class_type);

    if (!classTypeId) {
      throw new Error(`Missing class type in database: ${entry.class_type}`);
    }

    return {
      schedule_template_id: scheduleTemplate.id,
      class_type_id: classTypeId,
      week_day: entry.day,
      start_time: entry.start_time,
      end_time: entry.end_time,
      is_peak_class: entry.is_peak_class,
    };
  });

  await prisma.scheduleTemplateClass.createMany({
    data: scheduleTemplateClassesData,
  });

  for (const studio of studios) {
    const schedule = await prisma.schedule.create({
      data: {
        studio_id: studio.id,
        name: scheduleName,
        start_date: startDate,
      },
    });

    await prisma.classTemplate.createMany({
      data: scheduleTemplateClassesData.map((templateClass) => ({
        schedule_id: schedule.id,
        class_type_id: templateClass.class_type_id,
        week_day: templateClass.week_day,
        start_time: templateClass.start_time,
        end_time: templateClass.end_time,
        is_peak_class: templateClass.is_peak_class,
      })),
    });
  }

  console.log(
    `Created schedule template "${scheduleName}" and schedules for ${studios.length} studios`,
  );
}

if (require.main === module) {
  const prisma = new PrismaClient();

  void createSchedule(prisma).finally(async () => {
    await prisma.$disconnect();
  });
}
