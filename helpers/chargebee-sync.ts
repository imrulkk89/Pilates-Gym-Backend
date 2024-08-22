import { PrismaClient, Country } from '@prisma/client';
import { ChargeBee } from 'chargebee-typescript';
import delay from 'src/helpers/delay';

const allCouponList: any[] = [];

export default async function chargebeeSync(
  chargebee: ChargeBee,
  country: Country,
  prisma: PrismaClient,
) {
  const allItems = await chargebee.item.list({ limit: 100 }).request();
  const allPrices = await chargebee.item_price.list({ limit: 100 }).request();
  const allEntitlements = await chargebee.entitlement
    .list({ limit: 100 })
    .request();
  //const allCoupons = await chargebee.coupon.list({ limit: 100 }).request();

  const items = allItems.list.map((element: any) => element.item);
  const prices = allPrices.list.map((element: any) => element.item_price);
  const entitlements = allEntitlements.list.map(
    (element: any) => element.entitlement,
  );
  //const couponList = allCoupons.list.map((element: any) => element.coupon);

  const chargebeeInfos = items.map((item: any) => {
    const data: any = {
      item_id: item.id,
      name: item.name,
      description: item?.description || null,
      family_id: item.item_family_id,
      type: item.type,
      status: item.status,
      meta_data: item?.metadata || null,
    };

    if (item?.metadata?.total_class)
      data.total_class = item.metadata.total_class;

    if (item?.metadata?.class_price)
      data.class_price = item.metadata.class_price;

    return data;
  });

  chargebeeInfos.sort(
    (a: any, b: any) => a.meta_data?.order - b.meta_data?.order,
  );

  await Promise.all(
    chargebeeInfos.map(async (chargebeeInfo: any, index: number) => {
      const data = {
        ...chargebeeInfo,
        order: index + 1,
      };

      return await prisma.chargebeeInfo.upsert({
        where: { item_id: chargebeeInfo.item_id },
        update: data,
        create: data,
      });
    }),
  );

  const chargebeeItems = prices.map((element: any) => {
    // Find entitlement and attach
    const itemEntitlements = entitlements
      .filter((e: any) => e.entity_id === element.id)
      .map((e: any) => e.feature_id);

    return {
      item: element.item_id,
      price_id: element.id,
      price: element.price,
      entitlements: itemEntitlements,
      pricing_model: element.pricing_model,
      country_id: country.id,
      currency: element.currency_code,
      period: element?.period || null,
      period_unit: element?.period_unit || null,
    };
  });

  for (const chargebeeItem of chargebeeItems) {
    await prisma.chargebeeItem.upsert({
      where: { price_id: chargebeeItem.price_id },
      update: chargebeeItem,
      create: chargebeeItem,
    });
  }

  let couponList: any = [];
  await getAllChargebeeCoupons(chargebee);

  if (allCouponList.length) {
    couponList = [...allCouponList];
  } else {
    return;
  }

  const allPrismaCoupons = await prisma.coupon.findMany();
  const removedCoupons = allPrismaCoupons.filter(
    (coupon) => !couponList.find((c: any) => c.id === coupon.chargebee_id),
  );

  const coupons = couponList.map((coupon: any) => {
    const applicableItems = [];

    if (coupon.apply_on === 'each_specified_item') {
      coupon.item_constraints.forEach((element: any) => {
        element.item_price_ids &&
          element.item_price_ids.forEach((item: any) => {
            applicableItems.push(item);
          });
      });
    }

    return {
      chargebee_id: coupon.id,
      invoice_name: coupon?.invoice_name || null,
      discount_type: coupon.discount_type,
      discount_value: coupon.discount_percentage,
      duration_type: coupon.duration_type,
      valid_till: coupon.valid_till ? new Date(coupon.valid_till * 1000) : null,
      redemptions: coupon.redemptions,
      apply_on: coupon.apply_on,
      applicable_items: applicableItems,
      status: coupon.status,
      period: coupon.period ?? null,
      period_unit: coupon.period_unit ?? null,
    };
  });

  for (const coupon of coupons) {
    await prisma.coupon.upsert({
      where: { chargebee_id: coupon.chargebee_id },
      update: coupon,
      create: coupon,
    });
  }
  for (const coupon of removedCoupons) {
    await prisma.coupon.update({
      where: { chargebee_id: coupon.chargebee_id },
      data: {
        status: 'archived',
      },
    });
  }
}

const getAllChargebeeCoupons = async (
  chargebee: ChargeBee,
  nextOffset: any = null,
  recordsUpdated: number = 0,
): Promise<void> => {
  const options: any = {
    limit: 100, //max
  };

  if (nextOffset) options.offset = nextOffset;

  const couponResult = await chargebee.coupon.list(options).request();

  couponResult.list.forEach((element: any) => {
    allCouponList.push(element.coupon);
  });

  const recordsFetched = recordsUpdated + couponResult.list.length;

  if (couponResult.next_offset) {
    console.log('Waiting 1 second...');
    await delay(1000);

    //Get next page
    await getAllChargebeeCoupons(
      chargebee,
      couponResult.next_offset,
      recordsFetched,
    );
  }
};
