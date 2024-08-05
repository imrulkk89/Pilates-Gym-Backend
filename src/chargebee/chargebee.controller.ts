import { Controller, Get } from '@nestjs/common';
import { ChargebeeService } from './chargebee.service';
import { ChargebeeInfo } from '@prisma/client';

@Controller('chargebee')
export class ChargebeeController {
  constructor(private readonly chargebeeService: ChargebeeService) {}

  @Get('sync')
  async sync(): Promise<void> {
    return await this.chargebeeService.sync();
  }

  @Get('sync/subscriptions')
  async syncSubscriptions(): Promise<void> {
    //return await this.chargebeeService.syncSubscriptions();
    return;
  }

  @Get('plan-list')
  async findAllPlans(): Promise<ChargebeeInfo[]> {
    return await this.chargebeeService.findAllPlans();
  }

  @Get('shop-list')
  async findAllShopItems(): Promise<ChargebeeInfo[]> {
    return await this.chargebeeService.findAllShopItems();
  }
}
