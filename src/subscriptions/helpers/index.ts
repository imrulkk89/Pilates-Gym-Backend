import { Coupon } from '@prisma/client';
import { add, differenceInMonths } from 'date-fns';
import {
  ScheduleChangesDto,
  SubscriptionResponseDto,
  BillDetailsDto,
} from '../dto/response/subscription-response.dto';

export const addPeriodToDate = (
  date: Date,
  period: number,
  periodUnit: string,
  {
    discount_type,
    discount_value,
  }: { discount_type: string; discount_value: number },
): Date => {
  // If no period, return existing date
  if (!period) return date;

  // If is 100% discount, show next month value
  if (discount_type === 'percentage' && discount_value === 100) return date;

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

const getDiscountPrice = (
  originalPrice: number,
  coupon: Coupon,
  subscription: SubscriptionResponseDto,
): number => {
  // We only calculate discounts for percentage costs
  if (coupon?.discount_type !== 'percentage') return undefined;

  if (coupon.duration_type === 'limited_period') {
    // Check if next bill falls within coupon duration
    let couponEndDate = new Date();

    if (coupon.period) {
      couponEndDate = addPeriodToDate(
        subscription.created_at,
        coupon.period,
        coupon.period_unit,
        {
          discount_type: coupon.discount_type,
          discount_value: coupon.discount_value,
        },
      );
    }

    if (coupon.valid_till) couponEndDate = coupon.valid_till;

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
  };
};
