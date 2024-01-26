import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class SurveyService {
  constructor(private readonly primsaService: PrismaService) {}

  findAll() {
    return this.primsaService.survey.findMany({ where: { enable: true } });
  }
}
