import {
  Body,
  Controller,
  HttpException,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import * as Sentry from '@sentry/nestjs';
import { Estimate as ChargebeeEstimate } from 'chargebee-typescript/lib/resources';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { EstimateCreateDto } from './dto/estimate-create.dto';
import { EstimateSingleItemDto } from './dto/estimate-single-item.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateInvoiceEstimateInput } from 'src/chargebee/types/chargebee-estimate.types';

@Controller('estimate')
export class ChargebeeEstimateController {
  constructor(
    private readonly chargebee: ChargebeeService,
    private readonly prismaService: PrismaService,
  ) {}

  @Post('all-cost')
  async estimateCreate(
    @Body() dto: EstimateCreateDto,
  ): Promise<ChargebeeEstimate> {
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
  async singleChargeEstimate(
    @Req() req: Request,
    @Body() dto: EstimateSingleItemDto,
  ): Promise<ChargebeeEstimate> {
    try {
      const user = await this.prismaService.user.findUnique({
        where: {
          id: req.user['sub'],
        },
        include: {
          subscription: {
            include: {
              studio: {
                include: {
                  plan_set: {
                    include: {
                      plan_set_prices: {
                        include: {
                          price: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      const price = user.subscription.studio.plan_set.plan_set_prices.find(
        (price) => price.price.price_id === dto.item.id,
      );

      const estimateInput: CreateInvoiceEstimateInput = {
        ...dto,
        item: {
          ...dto.item,
          unitPrice: price?.price.price ?? undefined,
        },
      };

      const estimate =
        await this.chargebee.getSingleItemEstimate(estimateInput);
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
