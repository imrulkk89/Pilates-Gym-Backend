import { PrismaClient } from '@pronto-pilates/pronto-database';
import { Analytics } from '@segment/analytics-node';
import * as Sentry from '@sentry/nestjs';
import * as batchPromises from 'batch-promises';
import { addYears, getYear, isBefore, setYear } from 'date-fns';

console.log('Script started');

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENV,

  // Performance Monitoring
  tracesSampleRate: 1.0, //  Capture 100% of the transactions
});

Sentry.getCurrentScope().setTransactionName('Segment Identify script');

const prisma = new PrismaClient();
console.log('Prisma started');

console.log('Init Segment...');
const analytics = new Analytics({
  writeKey: process.env.SEGMENT_WRITE_KEY,
});

const identify = async (userId: string, traits: any = {}) => {
  try {
    // Identify user with traits
    analytics.identify({
      userId,
      traits,
    });

    console.log(`Segment: User ${userId} identify successful.`);
  } catch (error) {
    // log error
    console.log(error);
    Sentry.captureException(error);
  }
};

const getDiscountPrice = (originalPrice: number, discount = 0): number => {
  if (originalPrice) {
    return ((100 - discount) / 100) * originalPrice;
  }
  return 0;
};

const getDowngradePlan = (subscription: any): any =>
  subscription?.scheduled_changes?.find(
    (change: any) => change.old_item !== 'Roaming',
  );

const getDowngradeRoaming = (
  subscription: any,
  downgradePlan: any,
): boolean => {
  if (!subscription?.all_access) return false;

  if (subscription?.all_access === 'purchased') {
    // If downgrading roaming addon
    return !!subscription?.scheduled_changes?.find(
      (change: any) => change.old_item === 'Roaming',
    );
  }

  // Or losing an entitlement
  return !downgradePlan?.chargebee_price.entitlements.includes('roaming');
};

const getIdentifyMetrics = (user: any) => {
  const downgradePlan = getDowngradePlan(user.subscription);
  const downgradeRoaming = getDowngradeRoaming(
    user.subscription,
    downgradePlan,
  );

  const roamingType = user.subscription?.all_access;
  let roamingId = null;
  let roamingPrice = 0;

  if (!!roamingType && roamingType === 'purchased') {
    roamingId = user.subscription?.price_ids.find((id) =>
      id.includes('Roaming'),
    );

    roamingPrice = roamingId === 'Roaming-AUD-Monthly' ? 10 : 100;
  }

  // If downgradeRoaming exists, then roaming will be removed next period
  const isNextRoaming = !!roamingType && !downgradeRoaming;

  const chargebeeItem = user.subscription?.chargebee?.item_details?.find(
    (item) => item.period_unit === user.subscription.billing_period,
  );

  const singleBill = chargebeeItem
    ? chargebeeItem.price / 100 + chargebeeItem.tax / 100
    : 0;

  let singleDowngradePlanBill: number;

  let downgradePlanBill: number;

  if (downgradePlan) {
    singleDowngradePlanBill =
      downgradePlan?.chargebee_price.price / 100 +
      downgradePlan?.chargebee_price.tax / 100;

    downgradePlanBill = isNextRoaming
      ? singleDowngradePlanBill + roamingPrice
      : singleDowngradePlanBill;
  }

  const firstBill = singleBill + roamingPrice;
  const nextBill = singleBill + roamingPrice;

  let discountPrice: number;

  const couponDetails = user.subscription?.coupon_details;

  if (couponDetails?.discount_type === 'percentage') {
    discountPrice = getDiscountPrice(
      downgradePlan ? downgradePlanBill : nextBill,
      couponDetails.discount_value,
    );
    discountPrice = parseFloat(discountPrice.toFixed(2));
  }

  let nextBirthDay = setYear(user.birth_date, getYear(new Date()));

  if (isBefore(nextBirthDay, new Date())) {
    nextBirthDay = addYears(nextBirthDay, 1);
  }

  return {
    card_expiry: user.card_exp_month
      ? `${user.card_exp_month}/${user.card_exp_year}`
      : null,
    card_last_4_digits: user.masked_card_number?.slice(-4) ?? null,
    dob: user.birth_date,
    next_birth_day: nextBirthDay,
    year_of_birth: getYear(user.birth_date),
    email_consent: user.marketing_email,
    email: user.email,
    first_name: user.first_name,
    first_payment_amount: discountPrice ?? firstBill,
    home_studio: user.subscription?.studio?.name,
    home_studio_timezone: user.subscription?.studio?.timezone,
    membership_status: user.subscription?.status ?? user.status,
    mobile: `+${user.phone}`,
    plan_cadence: user.subscription?.billing_period,
    plan: user.subscription?.chargebee?.name,
    renewal_amount: discountPrice ?? nextBill,
    renewal_date: user.subscription?.next_billing_date,
    all_access: !!roamingType,
    sms_consent: user.marketing_sms,
    start_date: user.subscription?.start_date,
    last_name: user.last_name,
    region: user.country.name,
    deleted_at: user.deleted_at,
  };
};

async function main() {
  console.log('Getting all non-deleted users...');
  const allUsers = await prisma.user.findMany({
    where: {
      deleted_at: null,
    },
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
    },
  });

  type userWithSubscriptionType = (typeof allUsers)[0];

  console.log('Identifying users...');
  // Process 10 users at a time
  await batchPromises(
    10,
    allUsers,
    async (userWithSub: userWithSubscriptionType) => {
      try {
        // Get user traits
        const userTraits = getIdentifyMetrics(userWithSub);

        // Try to identify
        await identify(userWithSub.id, userTraits);
      } catch (error) {
        console.log(
          `Error during identify. User: ${userWithSub.id} : ${userWithSub.email}`,
        );
        return;
      }
    },
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
    await Sentry.close(1000);

    console.log('Close Sentry');
    console.log('Prisma disconnected');
    console.log('End Script');
  })
  .catch(async (e) => {
    console.error(e);
    Sentry.captureException(e);

    await prisma.$disconnect();

    await Sentry.close(1000);

    console.log('Close Sentry');
    console.log('Prisma disconnected');
    console.log('End Script');

    process.exit(1);
  });
