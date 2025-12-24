import { Injectable } from '@nestjs/common';
import { Country, Prisma } from '@prisma/client';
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

  async findById(id: string): Promise<Country | null> {
    return this.prismaService.country.findUnique({
      where: { id },
    });
  }
}
