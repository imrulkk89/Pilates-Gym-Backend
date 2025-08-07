import { Coupon, PriceType } from '@prisma/client';
import {
  add,
  addDays,
  addHours,
  addMonths,
  endOfDay,
  isAfter,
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
import { SubscriptionStatus } from '../types/subscriptionStatus';
import { FREE_TRIAL_DAYS } from '../constants';

export const addPeriodToDate = (
  date: Date,
  period: number,
  periodUnit: string,
): Date => {
  // If no period, return existing date
  if (!period) return date;

  return add(date, { [`${periodUnit}s`]: period });
};

const getNewPlan = (
  subscription: SubscriptionResponseDto,
): ScheduleChangesDto =>
  subscription.scheduled_changes.find(
    (change: ScheduleChangesDto) => change.old_item !== 'Roaming',
  );

export const getNewPlanRoaming = (
  subscription: SubscriptionResponseDto,
  newPlan: any,
): boolean => {
  if (!subscription.all_access) return false;

  if (subscription.all_access === 'purchased') {
    // If downgrading/upgrading roaming addon
    return !!subscription.scheduled_changes.find(
      (change: ScheduleChangesDto) => change.old_item === 'Roaming',
    );
  }

  // Or losing an entitlement
  return !newPlan?.chargebee_price.entitlements.includes('roaming');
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

  if (
    coupon.duration_type === 'one_time' &&
    subscription.status !== SubscriptionStatus.IN_TRIAL
  ) {
    return undefined;
  }

  if (coupon.duration_type === 'limited_period') {
    // Check if next bill falls within coupon duration
    const couponEndDate = getCouponEndDate(coupon, subscription);

    // To get accurate differenceInMonths, we need to add 1 hour to couponEndDate
    // to account for DST fix of NBD at 1AM
    if (!isAfter(addHours(couponEndDate, 1), subscription.next_billing_date)) {
      return undefined;
    }
  }

  const discountPrice = calculateDiscount(originalPrice, coupon.discount_value);

  return parseFloat(discountPrice.toFixed(2));
};

export const getNextBillingAmount = (
  subscription: SubscriptionResponseDto,
): BillDetailsDto => {
  const newPlan = getNewPlan(subscription);
  const newPlanRoaming = getNewPlanRoaming(subscription, newPlan);

  const chargebeeItem = subscription?.subscription_items.find(
    (item) => item.type === PriceType.PLAN,
  );

  const roamingPrice =
    (subscription?.subscription_items.find(
      (item) => item.type === PriceType.ADDON,
    )?.price.price ?? 0) / 100;
  const isRoaming = !!subscription?.all_access;

  // If downgradeRoaming exists, then roaming will be removed next period
  const isNextRoaming = isRoaming && !newPlanRoaming;

  const singleNewPlanBill =
    newPlan?.chargebee_price.price / 100 + newPlan?.chargebee_price.tax / 100;

  const newPlanBill = isNextRoaming
    ? singleNewPlanBill + roamingPrice
    : singleNewPlanBill;

  const singleBill =
    chargebeeItem?.price?.price / 100 + chargebeeItem?.price?.tax / 100;
  const nextBill =
    isNextRoaming && subscription.all_access === 'purchased'
      ? singleBill + roamingPrice
      : singleBill;

  const couponDetails = subscription.coupon_details;

  const discountPrice = getDiscountPrice(
    newPlan ? newPlanBill : nextBill,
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
    downgradePlan: newPlan,
    downgradePlanBill: newPlanBill,
    downgradePlanPeriod: newPlan?.chargebee_price.period_unit,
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

export const getCreditEndDate = (
  startDate: Date,
  timezone: string,
  { isTrial = false }: { isTrial?: boolean } = {},
): Date => {
  const startDateStudioTimeZone = toZonedTime(startDate, timezone);

  const baseDate = endOfDay(subDays(startDateStudioTimeZone, 1));

  const endDate = isTrial
    ? addDays(baseDate, FREE_TRIAL_DAYS)
    : addMonths(baseDate, 1);

  return fromZonedTime(endDate, timezone);
};
