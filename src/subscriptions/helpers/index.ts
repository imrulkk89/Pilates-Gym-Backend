import { Coupon } from '@prisma/client';
import {
  add,
  addMonths,
  differenceInMonths,
  endOfDay,
  startOfDay,
  subDays,
} from 'date-fns';
import {
  ScheduleChangesDto,
  SubscriptionResponseDto,
  BillDetailsDto,
} from '../dto/response/subscription-response.dto';
import {
  pauseEndedEmail,
  pauseScheduledEmail,
  pauseStartEmail,
  scheduledPauseEndedEmail,
  paymentOutstandingEmail,
} from 'src/common/constants/email';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';

export const addPeriodToDate = (
  date: Date,
  period: number,
  periodUnit: string,
): Date => {
  // If no period, return existing date
  if (!period) return date;

  return add(date, { [`${periodUnit}s`]: period });
};

const getDowngradePlan = (
  subscription: SubscriptionResponseDto,
): ScheduleChangesDto =>
  subscription.scheduled_changes.find(
    (change: ScheduleChangesDto) => change.old_item !== 'Roaming',
  );

const getDowngradeRoaming = (
  subscription: SubscriptionResponseDto,
  downgradePlan: any,
): boolean => {
  if (!subscription.all_access) return false;

  if (subscription.all_access === 'purchased') {
    // If downgrading roaming addon
    return !!subscription.scheduled_changes.find(
      (change: ScheduleChangesDto) => change.old_item === 'Roaming',
    );
  }

  // Or losing an entitlement
  return !downgradePlan?.chargebee_price.entitlements.includes('roaming');
};

const calculateDiscount = (originalPrice: number, discount = 0): number => {
  if (originalPrice) {
    return ((100 - discount) / 100) * originalPrice;
  }
  return 0;
};

export const getCouponEndDate = (
  coupon: Coupon,
  subscription: Partial<SubscriptionResponseDto>,
): Date | null => {
  if (!coupon) return null;

  if (
    coupon.duration_type === 'forever' ||
    coupon.duration_type === 'one_time'
  ) {
    return null;
  }

  let couponEndDate = new Date();

  if (coupon.period) {
    const startDate: Date =
      subscription.coupon_applied_at ?? subscription.created_at;

    couponEndDate = addPeriodToDate(
      // default to subscription.created_at for older users without the coupon date
      startDate,
      coupon.period,
      coupon.period_unit,
    );
  }

  if (coupon.valid_till) couponEndDate = coupon.valid_till;

  return couponEndDate;
};

const getDiscountPrice = (
  originalPrice: number,
  coupon: Coupon,
  subscription: SubscriptionResponseDto,
): number => {
  if (!coupon) return undefined;

  // We only calculate discounts for percentage costs
  if (coupon?.discount_type !== 'percentage') return undefined;

  if (coupon.duration_type === 'one_time') return undefined;

  if (coupon.duration_type === 'limited_period') {
    // Check if next bill falls within coupon duration
    const couponEndDate = getCouponEndDate(coupon, subscription);

    if (differenceInMonths(couponEndDate, subscription.next_billing_date) < 1) {
      return undefined;
    }
  }

  const discountPrice = calculateDiscount(originalPrice, coupon.discount_value);

  return parseFloat(discountPrice.toFixed(2));
};

export const getNextBillingAmount = (
  subscription: SubscriptionResponseDto,
): BillDetailsDto => {
  const downgradePlan = getDowngradePlan(subscription);
  const downgradeRoaming = getDowngradeRoaming(subscription, downgradePlan);

  const chargebeeItem = subscription?.chargebee.item_details.find(
    (item) => item?.period_unit === subscription?.billing_period,
  );

  const roamingPrice = subscription.billing_period === 'month' ? 10 : 100;
  const isRoaming = !!subscription?.all_access;

  // If downgradeRoaming exists, then roaming will be removed next period
  const isNextRoaming = isRoaming && !downgradeRoaming;

  const singleDowngradePlanBill =
    downgradePlan?.chargebee_price.price / 100 +
    downgradePlan?.chargebee_price.tax / 100;

  const downgradePlanBill = isNextRoaming
    ? singleDowngradePlanBill + roamingPrice
    : singleDowngradePlanBill;

  const singleBill = chargebeeItem?.price / 100 + chargebeeItem?.tax / 100;
  const nextBill =
    isNextRoaming && subscription.all_access === 'purchased'
      ? singleBill + roamingPrice
      : singleBill;

  const couponDetails = subscription.coupon_details;

  const discountPrice = getDiscountPrice(
    downgradePlan ? downgradePlanBill : nextBill,
    couponDetails,
    subscription,
  );

  // Get coupon end date to display
  let couponEndDate: Date | null = subscription.coupon_expire_at;
  if (!couponEndDate)
    couponEndDate = getCouponEndDate(couponDetails, subscription);

  return {
    amount: singleBill,
    period: subscription.billing_period,
    isRoaming,
    isNextRoaming,
    roamingPrice: roamingPrice,
    nextBill: nextBill,
    downgradePlan,
    downgradePlanBill,
    discountPrice: discountPrice?.toString(), // converted to string, since 0 is a valid value
    couponEndDate,
  };
};

export const pauseEmailTemplateMapping = {
  start: pauseStartEmail,
  end: pauseEndedEmail,
  scheduled: pauseScheduledEmail,
  end_scheduled: scheduledPauseEndedEmail,
  payment_outstanding: paymentOutstandingEmail,
};

export const getCreditStartDate = (startDate: Date, timezone: string): Date => {
  const startDateStudioTimeZone = toZonedTime(startDate, timezone);
  return fromZonedTime(startOfDay(startDateStudioTimeZone), timezone);
};

export const getCreditEndDate = (startDate: Date, timezone: string): Date => {
  const startDateStudioTimeZone = toZonedTime(startDate, timezone);
  return fromZonedTime(
    addMonths(endOfDay(subDays(startDateStudioTimeZone, 1)), 1),
    timezone,
  );
};
