import {
    Body,
    Controller,
    HttpException,
    HttpStatus,
    Post,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { EstimateCreateDto } from './dto/estimate-create.dto';

@Controller('estimate')
export class ChargebeeEstimateController {
    constructor(private readonly chargebee: ChargebeeService) { }

    @Post('sales-tax')
    async estimateCreate(@Body() dto: EstimateCreateDto) {
        try {
            const estimate = await this.chargebee.estimateCreateSubscriptionForItems({
                items: dto.subscriptionItems.map(i => ({
                    id: i.item_price_id,
                    qty: i.quantity,
                    unitPrice: i.unit_price,
                })),
                coupons: dto.couponIds,
                billingAddress: dto.billingAddress,
                startDate: dto.startDate,
                trialEndEpoch: dto.trialEnd,
                invoiceNow: true,
                currencyCode: dto.currencyCode,
            });

            return estimate;
        } catch (err: any) { // TODO: add Custom Exception Filter globally
            const details =
                err instanceof Error
                    ? err.message
                    : typeof err === 'object'
                        ? JSON.stringify(err)
                        : String(err);
            Sentry.captureException(err);
            throw new HttpException(`Failed to estimate: ${details}`, HttpStatus.BAD_GATEWAY);
        }
    }
}