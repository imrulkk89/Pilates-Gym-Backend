import {
  Body,
  Controller,
  HttpException,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Estimate as ChargebeeEstimate } from 'chargebee-typescript/lib/resources';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { EstimateCreateDto } from './dto/estimate-create.dto';
import { EstimateSingleItemDto } from './dto/estimate-single-item.dto';

@Controller('estimate')
export class ChargebeeEstimateController {
  constructor(private readonly chargebee: ChargebeeService) {}

  @Post('all-cost')
  async estimateCreate(@Body() dto: EstimateCreateDto): Promise<ChargebeeEstimate> {
    try {
      const estimate = await this.chargebee.estimateCreateSubscriptionForItems({
        items: dto.subscriptionItems.map(
          ({ item_price_id, quantity, unit_price }) => ({
            id: item_price_id,
            qty: quantity ?? 1,
            ...(typeof unit_price === 'number'
              ? { unitPrice: unit_price }
              : {}),
          }),
        ),
        coupons: dto.couponIds,
        shippingAddress: dto.shippingAddress || null,
        billingAddress: dto.billingAddress || null,
        startDate: dto.startDate,
        trialEndEpoch: dto.trialEnd,
        currencyCode: dto.currencyCode,
      });

      return estimate;
    } catch (err: any) {
      // TODO: add Custom Exception Filter globally
      let eventId: string | undefined;

      Sentry.withScope((scope) => {
        scope.setTransactionName('Chargebee Estimate Create');
        scope.setExtra('dto', dto);
        eventId = Sentry.captureException(err);
      });

      if (err instanceof HttpException) {
        throw err;
      }
      throw new HttpException(
        `Failed to estimate. Reference ID: ${eventId ?? 'unknown'}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  @UseGuards(AccessTokenGuard)
  @Post('single-charge')
  async singleChargeEstimate(@Body() dto: EstimateSingleItemDto) {
    try {
      const estimate = await this.chargebee.getSingleItemEstimate(dto);
      return estimate;
    } catch (err: any) {
      let eventId: string | undefined;

      Sentry.withScope((scope) => {
        scope.setTransactionName('Chargebee Single Charge Estimate');
        scope.setExtra('dto', dto);
        eventId = Sentry.captureException(err);
      });

      if (err instanceof HttpException) {
        throw err;
      }
      throw new HttpException(
        `Failed to estimate single charge. Reference ID: ${eventId ?? 'unknown'}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}
