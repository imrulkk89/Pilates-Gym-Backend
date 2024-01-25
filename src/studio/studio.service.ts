import { Injectable } from '@nestjs/common';
/* import { CreateStudioDto } from './dto/create-studio.dto';
import { UpdateStudioDto } from './dto/update-studio.dto'; */
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class StudioService {
  constructor(private readonly prismaService: PrismaService) {}

  /*  create(_createStudioDto: CreateStudioDto) {
    return 'This action adds a new studio';
  } */

  findAll() {
    return this.prismaService.homeStudio.findMany();
  }

  /*
  findOne(id: number) {
    return `This action returns a #${id} studio`;
  }

  update(id: number, updateStudioDto: UpdateStudioDto) {
    return `This action updates a #${id} studio`;
  }

  remove(id: number) {
    return `This action removes a #${id} studio`;
  } */
}
