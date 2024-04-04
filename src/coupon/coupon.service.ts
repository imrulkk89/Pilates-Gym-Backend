import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class CouponService {
  constructor(private readonly prismaService: PrismaService){}
 
  findOne(code: string) {
    return this.prismaService.coupon.findUnique({
      where: {
        chargebee_id: code
      }
    })
  }
}
