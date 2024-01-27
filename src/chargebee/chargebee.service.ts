import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateChargebeeInfoDto } from './dto/create-chargebee-info.dto';
import * as chargebee from 'chargebee';
import { ConfigService } from '@nestjs/config';
import { CreateUserDto } from 'src/users/dto/create-user.dto';

@Injectable()
export class ChargebeeService {
  private chargebee: any;
  constructor(
    private readonly prismaService: PrismaService,
    configService: ConfigService,
  ) {
    this.chargebee = chargebee;
    this.chargebee.configure({
      site: configService.get('CHARGEBEE_SITE'),
      api_key: configService.get('CHARGEBEE_API_KEY'),
    });
  }

  async sync(): Promise<void> {
    try {
      const itemResult = await this.chargebee.item.list({}).request();
      const items = itemResult.list.map((element: any) => element.item);

      const priceResult = await this.chargebee.item_price.list({}).request();
      const prices = priceResult.list.map((element: any) => element.item_price);

      const chargebeeItems = [];

      items.forEach((item: any) => {
        chargebeeItems.push({
          item_id: item.id,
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
          if (item.item_id === price.item_id) {
            result.push({
              ...item,
              price_id: price.id,
              price: price.price,
              pricing_model: price.pricing_model,
              currency: price.currency_code,
              period: price?.period || null,
              period_unit: price?.period_unit || null,
            });
          }
        });
      });

      return await this.updateOrCreateMany(result);
    } catch (error) {
      console.log(error);
    }
  }

  async createCustomer(createCustomerDto: CreateUserDto): Promise<any> {
    /*  const result = await this.chargebee.customer.create({
      first_name: createCustomerDto.first_name,
      last_name: createCustomerDto.last_name,
      email: createCustomerDto.email,
    });

    return result.customer; */
    let customer: any = createCustomerDto;

    this.chargebee.customer
      .create({
        first_name: createCustomerDto.first_name,
        last_name: createCustomerDto.last_name,
        email: createCustomerDto.email,
      })
      .request(function (error: any, result: any) {
        if (error) {
          //handle error
          console.log(error);
        } else {
          console.log(result);
          //let card = result.card;
          customer = result.customer;
        }
      });

    return customer;
  }

  private async updateOrCreateMany(
    chargebeeInfos: CreateChargebeeInfoDto[],
  ): Promise<void> {
    for (const chargebeeInfo of chargebeeInfos) {
      await this.prismaService.chargebeeInfo.upsert({
        where: { item_id: chargebeeInfo.item_id },
        update: chargebeeInfo,
        create: chargebeeInfo,
      });
    }
  }
}
