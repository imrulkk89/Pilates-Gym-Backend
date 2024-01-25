import {
  Controller,
  Get,
  /*   Post,
  Body,
  Patch,
  Param,
  Delete, */
} from '@nestjs/common';
import { SurveryService } from './survery.service';
/* import { CreateSurveryDto } from './dto/create-survery.dto';
import { UpdateSurveryDto } from './dto/update-survery.dto'; */

@Controller('survery')
export class SurveryController {
  constructor(private readonly surveryService: SurveryService) {}

  /* @Post()
  create(@Body() createSurveryDto: CreateSurveryDto) {
    return this.surveryService.create(createSurveryDto);
  } */

  @Get()
  findAll() {
    return this.surveryService.findAll();
  }

  /*   @Get(':id')
  findOne(@Param('id') id: string) {
    return this.surveryService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateSurveryDto: UpdateSurveryDto) {
    return this.surveryService.update(+id, updateSurveryDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.surveryService.remove(+id);
  } */
}
