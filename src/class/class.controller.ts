import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { WeekDay } from '@pronto-pilates/pronto-database';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { ClassService } from './class.service';

@Controller('class')
export class ClassController {
  constructor(private readonly classService: ClassService) {}

  @UseGuards(AccessTokenGuard)
  @Get('/offer/:studio_id/:weekday/:selected_date')
  async findOfferedClass(
    @Param('studio_id') studio_id: string,
    @Param('weekday') weekday: string,
    @Param('selected_date') selected_date: string,
    @Query('filters') filters: string,
  ) {
    let filterArray = [];
    if (filters) filterArray = filters.split(',');

    const weekdayEnum: WeekDay = WeekDay[weekday as keyof typeof WeekDay];
    return this.classService.getOfferedClass(
      studio_id,
      weekdayEnum,
      new Date(selected_date),
      filterArray,
    );
  }

  @Get('/types')
  async findClassTypes() {
    return this.classService.getVisibleClassTypes();
  }
}
