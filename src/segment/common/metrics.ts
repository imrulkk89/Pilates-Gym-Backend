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
      all_access:
        !!user.subscription.price_ids.find((item) =>
          item.includes('Roaming'),
        ) || user.subscription.item === 'Enthusiast-Plan',
      renewal_date: user.subscription.end_date,
    },
  };
};

export const bookingCommonMetrics = (user: any, booking: any) => {
  return {
    member_id: user.id,
    member_email: user.email,
    plan: user.subscription.chargebee.name,
    plan_cadence: user.subscription.billing_period,
    all_access: !!user.subscription?.price_ids.find((item: string) =>
      item.includes('Roaming'),
    ),
    studio: booking.studio.name,
    studio_id: booking.studio_id,
    class_date: booking.date,
    class_start_time: booking.class.start_time,
    class_end_time: booking.class.end_time,
    class_type: booking.class.class_type.name,
    booking_date: booking.created_at,
  };
};
