import { PrismaService } from 'src/prisma/prisma.service';

export const kisiCommonMetrics = async (email: string) => {
  const prismaService = new PrismaService();

  const user = await prismaService.user.findUnique({
    where: { email },
    include: {
      subscription: { include: { chargebee: true } },
    },
  });

  return {
    user,
    metrics: {
      member_email: user.email,
      member_name: `${user.first_name} ${user.last_name}`,
      plan: user.subscription.chargebee.name,
      plan_cadence: user.subscription.billing_period,
      all_access: !!user.subscription.price_ids.find((item) =>
        item.includes('Roaming'),
      ),
      renewal_date: user.subscription.end_date,
    },
  };
};
