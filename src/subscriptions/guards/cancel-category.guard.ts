import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CancelSubscriptionDto } from '../dto/cancel-subscription.dto';

@Injectable()
export class CancelCategoryOptionGuard implements CanActivate {
  constructor(readonly prismaService: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const cancelSubscriptionDto: CancelSubscriptionDto = request?.body;

    if (!cancelSubscriptionDto?.option_id || !cancelSubscriptionDto?.category_id) {
      throw new HttpException('Missing required fields!', HttpStatus.BAD_REQUEST);
    }

    const option = await this.prismaService.cancelReasonOption.findFirst({
      where: {
        id: cancelSubscriptionDto.option_id,
        category_id: cancelSubscriptionDto.category_id,
        is_active: true,
        category: { is_active: true },
      },
    });

    if (!option) {
      throw new HttpException(
        'Invalid cancellation reason!',
        HttpStatus.BAD_REQUEST,
      );
    }

    return true;
  }
}