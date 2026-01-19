import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { ChargebeeInfo } from '@prisma/client';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { ChargebeeService } from './chargebee.service';
import { ShopItem } from './types';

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

  @UseGuards(AccessTokenGuard)
  @Get('shop-list')
  async findAllShopItems(@Req() req: Request): Promise<ShopItem[]> {
    const userId: string = req.user['sub'];
    return await this.chargebeeService.findAllShopItems(userId);
  }
}
