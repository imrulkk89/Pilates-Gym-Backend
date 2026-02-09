import {
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CancelSubscriptionDto } from '../dto/cancel-subscription.dto';
import { EnrichedCancelSubscriptionBody } from '../types/cancelReasons';


@Injectable()
export class EnrichCancelSubscriptionPipe
  implements PipeTransform<CancelSubscriptionDto, Promise<EnrichedCancelSubscriptionBody>>
{
  constructor(private readonly prismaService: PrismaService) {}

  async transform(
    value: CancelSubscriptionDto,
  ): Promise<EnrichedCancelSubscriptionBody> {
    if (!value?.option_id || !value?.category_id) {
      throw new BadRequestException('Missing required fields!');
    }

    const cancelReason = await this.prismaService.cancelReasonOption.findFirst({
      where: {
        id: value.option_id,
        category_id: value.category_id,
        is_active: true,
        category: { is_active: true },
      },
      include: {
        category: true,
      },
    });

    if (!cancelReason) {
      throw new BadRequestException('Invalid cancellation reason!');
    }

    return {
      ...value,
      category_name: cancelReason.category.name,
      option_name: cancelReason.name
    }
  }
}
