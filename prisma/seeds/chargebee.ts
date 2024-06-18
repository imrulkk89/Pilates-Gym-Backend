import { PrismaClient, Country } from '@prisma/client';

export default async function chargebeeSync(
  allItems: any,
  allPrices: any,
  allCoupons: any,
  country: Country,
  prisma: PrismaClient,
) {
  const items = allItems.list.map((element: any) => element.item);
  const prices = allPrices.list.map((element: any) => element.item_price);
  const couponList = allCoupons.list.map((element: any) => element.coupon);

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

  const chargebeeItems = prices.map((element: any) => ({
    item: element.item_id,
    price_id: element.id,
    price: element.price,
    pricing_model: element.pricing_model,
    country_id: country.id,
    currency: element.currency_code,
    period: element?.period || null,
    period_unit: element?.period_unit || null,
  }));

  for (const chargebeeItem of chargebeeItems) {
    await prisma.chargebeeItem.upsert({
      where: { price_id: chargebeeItem.price_id },
      update: chargebeeItem,
      create: chargebeeItem,
    });
  }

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
    };
  });

  for (const coupon of coupons) {
    await prisma.coupon.upsert({
      where: { chargebee_id: coupon.chargebee_id },
      update: coupon,
      create: coupon,
    });
  }
}
