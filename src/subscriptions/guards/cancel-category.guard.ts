import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class CancelCategoryOptionGuard implements CanActivate {
  constructor(readonly prismaService: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const cancelSubscriptionDto = request?.body;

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
        'Invalid cancellation reason',
        HttpStatus.BAD_REQUEST,
      );
    }

    return true;
  }
}