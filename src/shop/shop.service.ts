import { Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { UsersService } from 'src/users/users.service';
import { InvoiceService } from 'src/invoice/invoice.service';

@Injectable()
export class ShopService {
  constructor(
    private readonly chargebeeService: ChargebeeService,
    private readonly usersService: UsersService,
    private readonly invoiceService: InvoiceService,
  ) {}

  async purchaseItem(userId: string, itemPriceId: string) {
    try {
      const user = await this.usersService.findUserById(userId);
      const chargebeeItem = await this.chargebeeService.findByPriceId(
        itemPriceId ?? 'Pronto-Grip-Socks-AUD',
      );

      const { invoice } = await this.chargebeeService.chargeForShopPurchase(
        user.chargebee_id,
        itemPriceId,
      );

      await this.invoiceService.createOrUpdate(
        invoice,
        { id: user.chargebee_id },
        {
          subscription_items: [
            { item_price_id: itemPriceId ?? 'Pronto-Grip-Socks-AUD' },
          ],
          item: chargebeeItem.item,
          chargebee_id: user.subscription.chargebee_id,
        },
        { masked_number: user.masked_card_number },
      );

      // Save transaction
      invoice.linked_payments.forEach(async (item: any) => {
        await this.invoiceService.createOrUpdateTransaction(invoice, item);
      });

      return { message: 'success' };
    } catch (error) {
      console.error(error);
      throw error;
    }
  }
}
