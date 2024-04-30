import { Controller, UseGuards, Get, Body, Param } from '@nestjs/common';
import { ClassService } from './class.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { OfferClassDto } from './dto/class.dto';
import { WeekDay } from '@prisma/client';

@Controller('class')
export class ClassController {
  constructor(private readonly classService: ClassService) {}

  @UseGuards(AccessTokenGuard)
  @Get('/offer/:studio_id/:weekday/:selected_date')
  async findOfferedClass(
    @Param('studio_id') studio_id: string,
    @Param('weekday') weekday: string,
    @Param('selected_date') selected_date: string,
  ) {
    const weekdayEnum: WeekDay = WeekDay[weekday as keyof typeof WeekDay];
    return this.classService.getOfferedClass(
      studio_id,
      weekdayEnum,
      new Date(selected_date),
    );
  }
}
