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
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { SubscriptionStatus } from '../types/subscriptionStatus';
import { FREE_TRIAL_DAYS } from '../constants';
import { SocketlabsService } from '../../socketlabs/socketlabs.service';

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

export const getIsRoamingDowngrading = (
  subscription: SubscriptionResponseDto,
  newPlan?: ScheduleChangesDto,
): boolean => {
  if (!subscription.all_access) return false;

  if (subscription.all_access === 'purchased') {
    // If downgrading roaming addon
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
): number | undefined => {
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

// Simple, testable helpers
export const calcTax = (
  amountCents?: number,
  fallbackTax?: number,
  taxRate?: number | null,
): number => {
  if (amountCents == null) {
    return Math.round(Number(fallbackTax ?? 0) * 100) / 100;
  }

  const useRate = taxRate !== null && taxRate !== undefined;

  const computed = useRate
    ? (amountCents * Number(taxRate)) / 100
    : Number(fallbackTax ?? 0);

  return Math.round(computed * 100) / 100;
};

export const findItem = (
  items: Array<{
    type: PriceType;
    price?: { price?: number; tax?: number; price_id?: string };
  }>,
  type: PriceType,
) => items.find((i) => i.type === type);

export const computeItemAmount = (
  priceCents?: number,
  fallbackTax?: number,
  isTaxExclusive?: boolean,
  taxRate?: number | null,
): { amount: number; tax: number; base: number } => {
  const tax = calcTax(priceCents, fallbackTax, taxRate ?? null);
  const base = (priceCents ?? 0) / 100;
  const amount = isTaxExclusive ? base : base + Number(tax.toFixed(2));
  return { amount, tax, base };
};

export const computeDiscountedItem = (
  priceCents?: number,
  fallbackTax?: number,
  isTaxExclusive?: boolean,
  taxRate?: number | null,
  coupon?: Coupon,
  subscription?: SubscriptionResponseDto,
  isDiscountEligible?: boolean,
): {
  base: number;
  discountBase: number;
  tax: number;
  amount: number;
  discountAmount: number;
} => {
  const original = computeItemAmount(
    priceCents,
    fallbackTax,
    isTaxExclusive,
    taxRate,
  );

  // Use getDiscountPrice to apply all coupon validation rules
  const discountedPrice =
    coupon && subscription && isDiscountEligible
      ? getDiscountPrice(original.base, coupon, subscription)
      : undefined;

  const discountBase =
    discountedPrice !== undefined ? discountedPrice : original.base;
  const discountAmount = Math.round((original.base - discountBase) * 100) / 100;

  let amount = original.amount;
  let tax = original.tax;

  if (isTaxExclusive) {
    const discountedTax =
      (discountBase || discountBase === 0) && taxRate
        ? discountBase * taxRate
        : 0;
    amount = Math.round((discountBase + discountedTax) * 100) / 100;
    tax = Math.round((discountedTax ?? 0) * 100) / 100;
  }

  // Tax-inclusive: keep original tax/amount; discount affects base numbers only
  return {
    base: original.base,
    discountBase,
    tax,
    amount,
    discountAmount,
  };
};

export const getNextBillingAmount = (
  subscription: SubscriptionResponseDto,
): BillDetailsDto => {
  // 1) Flags and inputs
  const newPlan = getNewPlan(subscription);
  const isRoamingDowngrading = getIsRoamingDowngrading(subscription, newPlan);
  const currentPlan = findItem(subscription.subscription_items, PriceType.PLAN);

  const currentlyHasRoaming = !!subscription.all_access;
  const isRoamingBillable =
    currentlyHasRoaming && subscription.all_access === 'purchased';

  const isTaxExclusive = subscription.user.country.require_billing_address;
  const hasTaxRate =
    isTaxExclusive &&
    subscription.tax_rate !== null &&
    subscription.tax_rate !== undefined;
  const taxRate = hasTaxRate ? Number(subscription.tax_rate) / 100 : null;

  const roamingAddon = isRoamingBillable
    ? findItem(subscription.subscription_items, PriceType.ADDON)
    : undefined;

  const isNextRoaming = currentlyHasRoaming && !isRoamingDowngrading;
  const isNextRoamingBillable =
    isNextRoaming && subscription.all_access === 'purchased';

  // 2) Discount calculations (includes base amounts, taxes, and discounted values)
  const couponDetails = subscription.coupon_details;

  const isEligible = (priceId?: string) => {
    const list = couponDetails?.applicable_items as string[] | undefined;
    if (!list || list.length === 0) return true;
    return priceId ? list.includes(priceId) : false;
  };

  const {
    amount: singleBill,
    tax: chargebeeItemTax,
    ...currentDiscounted
  } = computeDiscountedItem(
    currentPlan?.price?.price,
    currentPlan?.price?.tax,
    isTaxExclusive,
    taxRate,
    couponDetails,
    subscription,
    isEligible(currentPlan?.price?.price_id),
  );

  const {
    amount: singleNewPlanBill,
    tax: newPlanTax,
    ...newPlanDiscounted
  } = computeDiscountedItem(
    newPlan?.chargebee_price.price,
    newPlan?.chargebee_price.tax,
    isTaxExclusive,
    taxRate,
    couponDetails,
    subscription,
    isEligible(newPlan?.chargebee_price?.price_id),
  );

  const {
    amount: roamingPrice,
    tax: roamingTax,
    ...roamingDiscounted
  } = computeDiscountedItem(
    roamingAddon?.price?.price,
    roamingAddon?.price?.tax,
    isTaxExclusive,
    taxRate,
    couponDetails,
    subscription,
    isEligible(roamingAddon?.price?.price_id),
  );

  const newPlanBill = isNextRoamingBillable
    ? singleNewPlanBill + roamingPrice
    : singleNewPlanBill;

  const nextBill = isNextRoamingBillable
    ? singleBill + roamingPrice
    : singleBill;

  // 4) Final assembly
  const discountBase =
    (newPlan
      ? newPlanDiscounted.discountBase
      : currentDiscounted.discountBase) +
    (isNextRoaming ? roamingDiscounted.discountBase : 0);

  const totalDiscount =
    (newPlan
      ? newPlanDiscounted.discountAmount
      : currentDiscounted.discountAmount) +
    (isNextRoaming ? roamingDiscounted.discountAmount : 0);

  const totalSalesTax =
    (newPlan ? newPlanTax : chargebeeItemTax) +
    (isNextRoaming ? roamingTax : 0);

  const discountPrice = Math.round(discountBase * 100) / 100;

  const displayDiscountPrice =
    isTaxExclusive && discountPrice !== undefined
      ? Math.round((discountPrice + totalSalesTax) * 100) / 100
      : discountPrice;

  let couponEndDate: Date | null = subscription.coupon_expire_at;
  if (!couponEndDate)
    couponEndDate = getCouponEndDate(couponDetails, subscription);

  return {
    amount: singleBill,
    period: subscription.billing_period,
    isRoaming: currentlyHasRoaming,
    isNextRoaming,
    roamingPrice: roamingDiscounted.base,
    nextBill,
    downgradePlan: newPlan,
    downgradePlanBill: newPlanBill,
    downgradePlanPeriod: newPlan?.chargebee_price.period_unit,
    discountPrice: displayDiscountPrice?.toString(),
    couponEndDate,
    salesTax: totalSalesTax.toFixed(2),
    totalDiscount: totalDiscount.toFixed(2),
  };
};

export type PauseAction =
  | 'start'
  | 'end'
  | 'scheduled'
  | 'end_scheduled'
  | 'payment_outstanding';

export const pauseEmailTemplateMapping: Record<
  PauseAction,
  keyof SocketlabsService
> = {
  start: 'sendPauseStartEmail',
  end: 'sendPauseEndedEmail',
  scheduled: 'sendPauseScheduledEmail',
  end_scheduled: 'sendScheduledPauseEndedEmail',
  payment_outstanding: 'sendPaymentOutstandingEmail',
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
