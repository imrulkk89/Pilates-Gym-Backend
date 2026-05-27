import { Coupon, PriceType } from '@prisma/client';
import { fromTimestampInSeconds } from 'src/helpers/date-converters';
import {
  Estimate as ChargebeeEstimate,
  Subscription as ChargebeeSubscription,
} from 'chargebee-typescript/lib/resources';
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
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { SocketlabsService } from '../../socketlabs/socketlabs.service';
import { FREE_TRIAL_DAYS } from '../constants';
import { NextBillingEstimateDto } from '../dto/response/next-billing-estimate.dto';
import {
  BillDetailsDto,
  ScheduleChangesDto,
  SubscriptionResponseDto,
} from '../dto/response/subscription-response.dto';
import { SubscriptionStatus } from '../types/subscriptionStatus';

const ITEM_PRICE = {
  PLAN: 'plan_item_price',
  ADDON: 'addon_item_price',
};

type ITEM_PRICE = (typeof ITEM_PRICE)[keyof typeof ITEM_PRICE];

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

  const isTaxExclusive = subscription.user.country.show_sales_tax;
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

export const chargebeeEstimateAmount = (
  estimate: ChargebeeEstimate,
  showSalesTax: boolean,
): Partial<NextBillingEstimateDto> => {
  if (!estimate) {
    return {
      renewal_date: null,
      next_plan_name: null,
      line_item_cost: 0,
      discount_type: null,
      after_discount: 0,
      discount_percent: 0,
      coupon_discount: 0,
      tax_rate: 0,
      sales_tax: 0,
      sub_total: 0,
      total: 0,
      is_roaming_enable: false,
      roaming_price: 0,
    };
  }

  const sub = estimate.subscription_estimate;
  const inv = estimate.invoice_estimate;

  const renewal_date = sub?.next_billing_at
    ? new Date(sub.next_billing_at * 1000)
    : null;

  const toUnits = (cents: number): number => {
    const n = Number(cents);
    if (!Number.isFinite(n)) return 0;
    return Math.trunc(n) / 100;
  };

  const priceWithTax = (amount: number, taxRate: number): number => {
    if (!taxRate) return amount;
    const priceWithTax = Math.round(amount + (amount * taxRate) / 100);
    return priceWithTax;
  };

  // Keep all calculations in cents, convert to units only at return
  const totalCents = Number(inv?.total) || 0;
  const subTotalCents = showSalesTax ? Number(inv?.sub_total) || 0 : totalCents;

  const lineItemCostCents = (inv?.line_items ?? []).reduce(
    (sum, li) =>
      sum + (showSalesTax ? li.amount : priceWithTax(li.amount, li.tax_rate)),
    0,
  );

  let discountedPriceCents = 0;
  let discount_percent = 0;
  let discount_type: string | null = null;

  let next_plan_name: string | null = null;
  let is_roaming_enable = false;
  let roaming_price = 0;
  let tax_rate = 0;

  // Calculate sales tax once in cents
  const salesTaxCents =
    Array.isArray(inv?.taxes) && inv.taxes.length > 0
      ? inv.taxes.reduce((sum: number, t) => sum + (Number(t?.amount) || 0), 0)
      : 0;

  if (Array.isArray(inv?.discounts) && inv.discounts.length > 0) {
    const d = inv.discounts[0] || null;
    const discountPercentage = Number((d as any)?.discount_percentage);

    if (discountPercentage !== 100) {
      // If total is already after discount, we use discount percentage to calculate the original price
      // Then discount is just the difference between the original price and the total price
      const totalPrice = totalCents / (1 - discountPercentage / 100);
      discountedPriceCents = totalPrice - totalCents;
    } else {
      // When discount is 100%, total is 0
      discountedPriceCents = lineItemCostCents;
    }

    if (showSalesTax) {
      discountedPriceCents -= salesTaxCents;
    }

    discount_percent = Number.isFinite(discountPercentage)
      ? discountPercentage
      : 0;
    discount_type = d?.discount_type || null;
  }

  if (Array.isArray(inv?.line_items) && inv.line_items.length > 0) {
    const planItem = inv.line_items.find(
      (li) => li?.entity_type === ITEM_PRICE.PLAN,
    );
    const roamingItem = inv.line_items.find(
      (li) =>
        li?.entity_type === ITEM_PRICE.ADDON &&
        li?.entity_id?.includes('Roaming'),
    );

    if (planItem) {
      next_plan_name = planItem.description || null;
      tax_rate = planItem.tax_rate || 0;
    }

    if (roamingItem) {
      is_roaming_enable = true;
      // For tax-inclusive regions, include tax in roaming price (use plan's tax_rate)
      roaming_price = !showSalesTax
        ? priceWithTax(roamingItem.amount || 0, tax_rate)
        : roamingItem.amount || 0;
    }
  }

  return {
    renewal_date,
    next_plan_name,
    line_item_cost: toUnits(Math.round(lineItemCostCents)),
    discount_type,
    after_discount: toUnits(Math.round(totalCents)), // Estimates API returns total as amount after discount
    discount_amount: toUnits(Math.round(discountedPriceCents)),
    discount_percent,
    coupon_discount: toUnits(Math.round(discountedPriceCents)),
    tax_rate,
    sales_tax: toUnits(Math.round(salesTaxCents)),
    sub_total: toUnits(Math.round(subTotalCents)),
    total: toUnits(Math.round(totalCents)),
    is_roaming_enable,
    roaming_price: toUnits(Math.round(roaming_price)),
  };
};

export function getActivatedDate(
  chargebeeSubscription: ChargebeeSubscription,
  fallback: Date,
): Date | null {
  if (chargebeeSubscription.status !== SubscriptionStatus.ACTIVE) {
    return null;
  }
  if (chargebeeSubscription.activated_at) {
    return fromTimestampInSeconds(chargebeeSubscription.activated_at);
  }
  return fallback;
}
