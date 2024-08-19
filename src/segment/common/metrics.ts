import { PrismaService } from 'src/prisma/prisma.service';

export const getIdentifyMetrics = async (userId: string) => {
  const prismaService = new PrismaService();

  const user = await prismaService.user.findUnique({
    where: { id: userId },
    include: {
      subscription: {
        include: {
          chargebee: {
            include: { item_details: true },
          },
          studio: true,
        },
      },
    },
  });

  const roamingType = user.subscription?.all_access;
  let roamingId = null;
  let roamingPrice = 0;

  if (!!roamingType && roamingType === 'purchased') {
    roamingId = user.subscription?.price_ids.find((id) =>
      id.includes('Roaming'),
    );

    roamingPrice = roamingId === 'Roaming-AUD-Monthly' ? 10 : 100;
  }

  const chargebeeItem = user.subscription?.chargebee?.item_details?.find(
    (item) => item.period_unit === user.subscription.billing_period,
  );

  const singleBill = chargebeeItem.price / 100 + chargebeeItem.tax / 100;

  const nextBill = singleBill + roamingPrice;

  return {
    card_expiry: user.card_exp_month
      ? `${user.card_exp_month}/${user.card_exp_year}`
      : null,
    card_last_4_digits: user.masked_card_number?.slice(-4) ?? null,
    dob: user.birth_date,
    email_consent: user.marketing_email,
    email: user.email,
    first_name: user.first_name,
    first_payment_amount: singleBill + roamingPrice,
    home_studio: user.subscription?.studio.name,
    membership_status: user.status,
    mobile: user.phone,
    plan_cadence: user.subscription?.billing_period,
    plan: user.subscription?.chargebee?.name,
    renewal_amount: nextBill,
    renewal_date: user.subscription?.end_date,
    all_access: !!roamingType,
    sms_consent: user.marketing_sms,
    start_date: user.subscription?.start_date,
    surname: user.last_name,
    region: 'Australia',
  };
};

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
      all_access: !!user.subscription.all_access,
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
    all_access: !!user.subscription?.all_access,
    studio: booking.studio.name,
    studio_id: booking.studio_id,
    class_date: booking.date,
    class_start_time: booking.class.start_time,
    class_end_time: booking.class.end_time,
    class_type: booking.class.class_type.name,
    booking_date: booking.created_at,
  };
};
