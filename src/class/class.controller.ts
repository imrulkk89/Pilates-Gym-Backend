import { Controller, UseGuards, Get, Param, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { ClassService } from './class.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { WeekDay } from '@prisma/client';
import { UpcomingSlotsQueryDto } from './dto/upcoming-slots-query.dto';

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

  @UseGuards(AccessTokenGuard)
  @Get('/orientation/:studio_id')
  async findOrientationClasses(@Param('studio_id') studio_id: string) {
    return this.classService.getOrientationClasses(studio_id);
  }

  @Get('/types')
  async findClassTypes() {
    return this.classService.getVisibleClassTypes();
  }

  @UseGuards(AccessTokenGuard)
  @Get('/booking/:booking_id')
  async getClassByBookingId(@Param('booking_id') booking_id: string) {
    return this.classService.getClassByBookingId(booking_id);
  }

  @UseGuards(AccessTokenGuard)
  @Get('/upcoming-slots')
  async getUpcomingSlots(
    @Query() query: UpcomingSlotsQueryDto,
    @Req() req: Request,
  ) {
    const userId = req.user['sub'];
    return this.classService.getUpcomingSlots(
      query.studio_id,
      query.start_time,
      query.class_type_id,
      query.week_day,
      userId,
    );
  }
}
