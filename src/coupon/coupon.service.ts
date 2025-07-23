import { Injectable } from '@nestjs/common';
import { Coupon } from '@pronto-pilates/pronto-database';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class CouponService {
  constructor(private readonly prismaService: PrismaService) {}

  findOne(code: string): Promise<Coupon | null> {
    return this.prismaService.coupon.findFirst({
      where: {
        chargebee_id: {
          equals: code,
          mode: 'insensitive',
        },
      },
    });
  }
}
