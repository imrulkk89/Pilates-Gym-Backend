import { Injectable } from '@nestjs/common';
import { Prisma } from '@pronto-pilates/pronto-database';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class CountryService {
  constructor(private readonly prismaService: PrismaService) {}

  async findAll(): Promise<
    Prisma.CountryGetPayload<{ include: { state: true } }>[]
  > {
    return this.prismaService.country.findMany({
      include: {
        state: true,
      },
      orderBy: {
        name: 'asc',
      },
    });
  }
}
