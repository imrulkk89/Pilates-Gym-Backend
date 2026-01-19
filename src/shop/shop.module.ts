import { Module } from '@nestjs/common';
import { ShopController } from './shop.controller';
import { ShopService } from './shop.service';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { UsersModule } from 'src/users/users.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { StudioModule } from 'src/studio/studio.module';

@Module({
  imports: [ChargebeeModule, UsersModule, InvoiceModule, StudioModule],
  controllers: [ShopController],
  providers: [ShopService],
})
export class ShopModule {}
