import { Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";

@Injectable()
export class CancelReasonService {
  constructor(private readonly prismaService: PrismaService) {}

  async getAllCancelReasons() {
    return this.prismaService.cancelReasonCategory.findMany({
      where: { is_active: true },
      include: { options: { where: { is_active: true } } },
      orderBy: { sort_order: 'asc' },
    });
  }
}