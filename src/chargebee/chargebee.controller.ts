import { Controller, Get, Param } from '@nestjs/common';
import { ChargebeeService } from './chargebee.service';
import { ChargebeeInfo } from '@prisma/client';

@Controller('chargebee')
export class ChargebeeController {
  constructor(private readonly chargebeeService: ChargebeeService) {}

  @Get('sync')
  async sync(): Promise<void> {
    return await this.chargebeeService.sync();
  }

  @Get('plan-list')
  async findAllPlans(): Promise<ChargebeeInfo[]> {
    return await this.chargebeeService.findAllPlans();
  }

  @Get('plan-list/:studioId')
  async findAllStudioPlans(
    @Param('studioId') studioId: string,
  ): Promise<ChargebeeInfo[]> {
    return await this.chargebeeService.findAllPlansByStudioId(studioId);
  }

  @Get('shop-list')
  async findAllShopItems(): Promise<ChargebeeInfo[]> {
    return await this.chargebeeService.findAllShopItems();
  }
}
