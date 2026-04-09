import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
/* import { CreateStateDto } from './dto/create-state.dto';
import { UpdateStateDto } from './dto/update-state.dto'; */

@Injectable()
export class StateService {
  constructor(private readonly prismaService: PrismaService) {}
  /* create(createStateDto: CreateStateDto) {
    return 'This action adds a new state';
  } */

  findAll() {
    return this.prismaService.state.findMany({
      include: {
        country: true,
        town: true,
      },
    });
  }

  /*  findOne(id: number) {
    return `This action returns a #${id} state`;
  }

  update(id: number, updateStateDto: UpdateStateDto) {
    return `This action updates a #${id} state`;
  }

  remove(id: number) {
    return `This action removes a #${id} state`;
  } */

  findAllByCountry(country_id: string) {
    return this.prismaService.state.findMany({
      where: { country_id: country_id },
      include: {
        country: {
          include: {
            _count: {
              select: {
                studio: { where: { archived_at: null } },
              },
            },
          },
        },
      },
    });
  }
}
