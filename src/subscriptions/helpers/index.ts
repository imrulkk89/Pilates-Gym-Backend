import { add } from 'date-fns';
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

  // If not 100% discount, show next month value
  if (discount_type === 'percentage' && discount_value !== 100) return date;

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

const getDiscountPrice = (originalPrice: number, discount = 0): number => {
  if (originalPrice) {
    return ((100 - discount) / 100) * originalPrice;
  }
  return 0;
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

  let discountPrice: number;

  const couponDetails = subscription.coupon_details;

  if (couponDetails?.discount_type === 'percentage') {
    discountPrice = getDiscountPrice(
      downgradePlan ? downgradePlanBill : nextBill,
      couponDetails.discount_value,
    );
    discountPrice = parseFloat(discountPrice.toFixed(2));
  }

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
