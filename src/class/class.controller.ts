import { Controller, UseGuards, Get, Body } from '@nestjs/common';
import { ClassService } from './class.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { OfferClassDto } from './dto/class.dto';
import { WeekDay } from '@prisma/client';

@Controller('class')
export class ClassController {
  constructor(private readonly classService: ClassService) {}

  @UseGuards(AccessTokenGuard)
  @Get('/offer')
  async findOfferedClass(@Body() body: OfferClassDto){
    const { studio_id, weekday } = body;

    const weekdayEnum: WeekDay = WeekDay[weekday as keyof typeof WeekDay];    
    return  this.classService.getOfferedClass(body.studio_id, weekdayEnum);
  }
}
