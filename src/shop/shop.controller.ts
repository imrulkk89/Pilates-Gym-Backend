import { Controller, UseGuards, Post, Req, Body } from '@nestjs/common';
import { Request } from 'express';
import * as Sentry from '@sentry/nestjs';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { ShopService } from './shop.service';

@Controller('shop')
export class ShopController {
  constructor(private readonly shopService: ShopService) {}

  @UseGuards(AccessTokenGuard)
  @Post('purchase')
  async purchaseItem(@Req() req: Request, @Body() body: { price_id: string }) {
    const userId = req.user['sub'];

    try {
      return await this.shopService.purchaseItem(userId, body.price_id);
    } catch (error) {
      Sentry.captureException(error);
      return error;
    }
  }
}
