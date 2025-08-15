import { Controller, Get, Param } from '@nestjs/common';
import { ChargebeeInfo } from '@pronto-pilates/pronto-database';
import { ChargebeeService } from './chargebee.service';

@Controller('chargebee')
export class ChargebeeController {
  constructor(private readonly chargebeeService: ChargebeeService) {}

  @Get('sync')
  async sync(): Promise<{ message: string }> {
    return { message: 'This action is deprecated.' };
  }

  @Get('plan-list')
  async findAllPlans(): Promise<ChargebeeInfo[]> {
    return await this.chargebeeService.findAllPlans();
  }

  @Get('plan-list/regions/:regionId')
  async findAllRegionsPlans(
    @Param('regionId') regionId: string,
  ): Promise<any[]> {
    return await this.chargebeeService.findAllPlansByRegionId(regionId);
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
