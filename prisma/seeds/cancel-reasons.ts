import { PrismaClient, ResponsibleParty } from "@prisma/client";

const prisma = new PrismaClient();

type CancelReasonSeed = {
  slug: string;
  name: string;
  responsible: ResponsibleParty
  detailOptions: { name: string; }[];
};

const cancelReasons: CancelReasonSeed[] = [
  {
    slug: "health",
    name: "Health",
    responsible: ResponsibleParty.THEM,
    detailOptions: [
      { name: "Injury" },
      { name: "Pregnant" },
      { name: "Illness" },
      { name: "Other" },
    ],  
  },
  {
    slug: "relocation",
    name: "Relocation",
    responsible: ResponsibleParty.THEM,
    detailOptions: [{ name: "Moved to a new area" }],
  },
  {
    slug: "travel",
    name: "Travel",
    responsible: ResponsibleParty.THEM,
    detailOptions: [
      { name: "Holiday" },
      { name: "Away for an extended duration" },
    ],
  },
  {
    slug: "financial",
    name: "Financial",
    responsible: ResponsibleParty.THEM,
    detailOptions: [
      { name: "Too expensive" },
      { name: "Saving Money" },
    ],
  },
  {
    slug: "location",
    name: "Location",
    responsible: ResponsibleParty.THEM,
    detailOptions: [
      { name: "Studio is too far" },
      { name: "Found something closer to home" },
    ],
  },
  {
    slug: "booking",
    name: "Booking",
    responsible: ResponsibleParty.US,
    detailOptions: [
      { name: "Can't get my preferred class time" },
      { name: "Incorrect $7 penalty fees" },
      { name: "Booking process" },
    ],
  },
  {
    slug: "classes",
    name: "Classes",
    responsible: ResponsibleParty.US,
    detailOptions: [
      { name: "Not enjoying the classes" },
      { name: "Not enough variety" },
      { name: "Too difficult" },
      { name: "Too easy" },
    ],
  },
  {
    slug: "time",
    name: "Time",
    responsible: ResponsibleParty.US,
    detailOptions: [
      { name: "Does not fit in with schedule" },
      { name: "Too busy" },
    ],
  },
  {
    slug: "not-engaged",
    name: "Not Engaged/Not Enjoying it",
    responsible: ResponsibleParty.US,
    detailOptions: [
      { name: "Lost motivation" },
      { name: "Reformer Pilates is not for me" },
      { name: "Joined another studio/gym" },
      { name: "Prefer in-person instructors" },
    ],
  },
  {
    slug: "other",
    name: "Other",
    responsible: ResponsibleParty.THEM,
    detailOptions: [
      { name: "Personal reasons" },
      { name: "Other commitments" },
    ],
  },
];

async function main() {
  for (let i = 0; i < cancelReasons.length; i++) {
    const cat = cancelReasons[i];

    await prisma.cancelReasonCategory.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        is_active: true,
      },
      create: {
        slug: cat.slug,
        name: cat.name,
        sort_order: i,
        responsible: cat.responsible,
        is_active: true,
        options: {
          create: cat.detailOptions.map((opt) => ({
            name: opt.name,
            is_active: true,
          })),
        },
      },
    });

    // Ensure options are up-to-date (handle updates + new options)
    const category = await prisma.cancelReasonCategory.findUnique({
      where: { slug: cat.slug },
      select: { id: true },
    });

    if (!category) continue;

    for (let j = 0; j < cat.detailOptions.length; j++) {
      const opt = cat.detailOptions[j];
      await prisma.cancelReasonOption.upsert({
        where: { category_id_name: { category_id: category.id, name: opt.name } },
        update: {
          name: opt.name,
          is_active: true,
        },
        create: {
          category_id: category.id,
          name: opt.name,
          is_active: true,
        },
      });
    }
    
  }
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  });