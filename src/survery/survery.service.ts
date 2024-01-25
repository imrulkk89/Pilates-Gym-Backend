import { Injectable } from '@nestjs/common';
/* import { CreateSurveryDto } from './dto/create-survery.dto';
import { UpdateSurveryDto } from './dto/update-survery.dto'; */
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class SurveryService {
  constructor(private readonly primsaService: PrismaService) {}

  /*  create(createSurveryDto: CreateSurveryDto) {
    return 'This action adds a new survery';
  } */

  findAll() {
    return this.primsaService.survey.findMany({ where: { enable: true } });
  }

  /*
  findOne(id: number) {
    return `This action returns a #${id} survery`;
  }

  update(id: number, updateSurveryDto: UpdateSurveryDto) {
    return `This action updates a #${id} survery`;
  }

  remove(id: number) {
    return `This action removes a #${id} survery`;
  } */
}
