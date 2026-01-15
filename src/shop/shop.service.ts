import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { StudioService } from 'src/studio/studio.service';
import { UsersService } from 'src/users/users.service';

@Injectable()
export class ShopService {
  constructor(
    private readonly chargebeeService: ChargebeeService,
    private readonly usersService: UsersService,
    private readonly invoiceService: InvoiceService,
    private readonly studioService: StudioService,
  ) {}

  async purchaseItem(userId: string, itemPriceId: string) {
    try {
      const user = await this.usersService.findUserById(userId);
      const studioShippingAddress =
        await this.studioService.getStudioShippingAddressById(
          user.subscription.studio_id,
        );

      const { invoice } = await this.chargebeeService.createCharge(
        user.chargebee_id,
        itemPriceId,
        { shippingAddress: studioShippingAddress },
      );

      await this.invoiceService.createOrUpdate(invoice);

      // Save transaction
      invoice.linked_payments.forEach(async (item: any) => {
        await this.invoiceService.createOrUpdateTransaction(invoice, item);
      });

      return { message: 'success' };
    } catch (error) {
      console.error(error);
      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }
}
