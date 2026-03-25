import { PrismaService } from 'src/prisma/prisma.service';
import { BookingWithClassAndStudio } from 'src/booking/types';
import { UserWithSubscription } from 'src/users/types';
import { InvoiceWithUserSubscription } from 'src/invoice/types';
import { addYears, getYear, isBefore, setYear } from 'date-fns';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { countryReplyEmailMetrics } from 'src/country/helpers';
import { normalizeDateOnlyToNoon } from 'src/helpers/date-converters';

type BillingAddress = {
  line_1?: string;
  line_2?: string;
  city?: string;
  state?: string;
  zip?: string;
};

export const getIdentifyMetrics = async (
  userId: string,
  { isSignup = false } = {},
) => {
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
      country: true,
      inviter: { select: { invite_flow_type: true } },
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

  // Normalize birth_date before date calculations to prevent timezone issues
  const normalizedBirthDate = normalizeDateOnlyToNoon(user.birth_date);
  let nextBirthDay = setYear(normalizedBirthDate, getYear(new Date()));

  if (isBefore(nextBirthDay, new Date())) {
    nextBirthDay = addYears(nextBirthDay, 1);
  }

  const billingAddress = (user.billing_address ?? undefined) as
    | Partial<BillingAddress>
    | undefined;

  const traits: any = {
    card_expiry: user.card_exp_month
      ? `${user.card_exp_month}/${user.card_exp_year}`
      : null,
    card_last_4_digits: user.masked_card_number?.slice(-4) ?? null,
    dob: normalizedBirthDate,
    next_birth_day: nextBirthDay,
    year_of_birth: getYear(normalizedBirthDate),
    email_consent: user.marketing_email,
    email: user.email,
    first_name: user.first_name,
    home_studio: user.subscription?.studio.name,
    home_studio_timezone: user.subscription?.studio?.timezone,
    membership_status: user.subscription?.status,
    mobile: `+${user.phone}`, // Send phone in E.164 format
    plan_cadence: user.subscription?.billing_period,
    plan: user.subscription?.chargebee?.name,
    renewal_amount: nextBill,
    renewal_date: user.subscription?.next_billing_date,
    all_access: !!roamingType,
    sms_consent: user.marketing_sms,
    start_date: user.subscription?.start_date,
    last_name: user.last_name,
    address_line_1: billingAddress?.line_1,
    address_line_2: billingAddress?.line_2,
    city: billingAddress?.city,
    state: billingAddress?.state,
    postcode: billingAddress?.zip ?? '',
    region: user.country.name,
    region_code: user.country.country_code,
    reply_to_email: countryReplyEmailMetrics[user.country.country_code],
    country: user.country.name,
    country_code: user.country.country_code,
    discount_code: user.subscription?.coupon,
    invite_flow_type: user.inviter?.invite_flow_type ?? null,
  };

  if (isSignup) {
    traits.first_payment_amount = singleBill + roamingPrice;
    traits.join_date = new Date();

    traits.sign_up_coupon = user.subscription?.coupon ?? null;

    if (user.subscription?.status === SubscriptionStatus.IN_TRIAL) {
      traits.currently_free_trial = true;
      traits.originally_free_trial = true;
    }

    // Get survey data
    const survey = await prismaService.survey.findUnique({
      where: { id: user.subscription?.survey_id ?? '' },
    });

    if (survey) traits.heard_about_us = survey.description;
  }

  return traits;
};

export const DoorAccessCommonMetrics = async (
  email: string,
  providerName: string,
) => {
  if (!email)
    throw new Error(
      `${providerName}: No email specified to get Segment metrics`,
    );

  const prismaService = new PrismaService();

  const user = await prismaService.user.findUnique({
    where: { email },
    include: {
      subscription: { include: { chargebee: true } },
      country: true,
    },
  });

  return {
    user,
    metrics: {
      member_email: user.email,
      member_name: `${user.first_name} ${user.last_name}`,
      plan: user.subscription?.chargebee?.name,
      plan_cadence: user.subscription?.billing_period,
      all_access: !!user.subscription?.all_access,
      renewal_date: user.subscription?.next_billing_date,
      provider: providerName,
      region_code: user.country.country_code,
      region: user.country.name,
    },
  };
};

// TODO: Deprecate this once KISI is moved inside door acccess provider factory
export const kisiCommonMetrics = async (email: string) => {
  if (!email)
    throw new Error('Kisi: No email specified to get Segment metrics');

  const prismaService = new PrismaService();

  const user = await prismaService.user.findUnique({
    where: { email },
    include: {
      subscription: { include: { chargebee: true } },
      country: true,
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
      renewal_date: user.subscription.next_billing_date,
      region_code: user.country.country_code,
      region: user.country.name,
    },
  };
};

export const bookingCommonMetrics = (
  user: UserWithSubscription,
  booking: Partial<BookingWithClassAndStudio> & { is_admin_action?: boolean },
) => {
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
    num_reformers: booking.class.class_size,
    region_code: user.country.country_code,
    region: user.country.name,
    is_admin_action: booking.is_admin_action,
  };
};

export const invoiceCommonMetrics = (invoice: InvoiceWithUserSubscription) => {
  return {
    invoice_id: invoice.id,
    invoice_no: invoice.chargebee_id,
    studio: invoice.user.subscription.studio.name ?? null,
    studio_id: invoice.user.subscription.studio_id ?? null,
    date: invoice.created_at,
    paid_date: invoice.paid_date,
    date_from: invoice.date_from,
    date_to: invoice.date_to,
    revenue: invoice.sub_total + invoice.tax, // Segment reserved property. Added to test effect in MixPanel
    amount: invoice.sub_total + invoice.tax,
    refunded_amount: invoice.refunded_amount,
    currency_code: invoice.currency_code,
    currency: invoice.currency_code, // Segment reserved property. Added to test effect in MixPanel
    written_off_amount: invoice.written_off_amount,
    tax: invoice.tax,
    status: invoice.status,
    price_ids: invoice.price_ids,
    region_code: invoice.user.country.country_code,
    region: invoice.user.country.name,
  };
};
