import { Controller, Get } from '@nestjs/common';
import { ChargebeeService } from './chargebee.service';
import * as chargebee from 'chargebee';

@Controller('chargebee')
export class ChargebeeController {
  chargebee: any;

  constructor(private readonly chargebeeService: ChargebeeService) {
    //this.chargebee = new ChargeBee();
    this.chargebee = chargebee;
    this.chargebee.configure({
      site: 'prontopilates-test',
      api_key: 'test_dOsQlu7Ad5OOfiEZ4w9hnddaJLsu45H5',
    });
  }

  @Get('sync')
  async sync(): Promise<void> {
    try {
      const itemResult = await this.chargebee.item.list({}).request();
      const items = itemResult.list.map((element: any) => element.item);

      const priceResult = await this.chargebee.item_price.list({}).request();
      const prices = priceResult.list.map((element: any) => element.item_price);

      const chargebeeItems = [];

      items.forEach((item: any) => {
        chargebeeItems.push({
          chargebee_id: item.id,
          name: item.name,
          description: item?.description || null,
          family_id: item.item_family_id,
          type: item.type,
          status: item.status,
        });
      });

      const result = [];

      chargebeeItems.forEach((item: any) => {
        prices.forEach((price: any) => {
          if (item.chargebee_id === price.item_id) {
            result.push({
              ...item,
              price: price.price,
              pricing_model: price.pricing_model,
              currency: price.currency_code,
              period: price?.period || null,
              period_unit: price?.period_unit || null,
            });
          }
        });
      });

      return await this.chargebeeService.updateOrCreateMany(result);
    } catch (error) {
      console.log(error);
    }
  }
}
