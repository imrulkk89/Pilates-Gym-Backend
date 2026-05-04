import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import {
  UserStudio,
  UserStudioPipe,
  UserWithStudio,
} from 'src/common/pipes/user-studio.pipe';
import { ActivityService } from './activity.service';
import { AdminCheckInDto } from './dto';

@Controller('activity')
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @UseGuards(AccessTokenGuard)
  @Get('metrics')
  getUserActivityMetrics(
    @UserStudio(UserStudioPipe) userWithStudio: UserWithStudio,
  ) {
    return this.activityService.getUserActivityMetrics(userWithStudio);
  }

  @UseGuards(AccessTokenGuard)
  @Get('streak')
  getStreak(@UserStudio(UserStudioPipe) userWithStudio: UserWithStudio) {
    return this.activityService.getStreakData(userWithStudio.userId);
  }

  @UseGuards(JwtOrTokenAuthGuard)
  @Post('admin-check-in')
  adminCheckIn(@Body() body: AdminCheckInDto) {
    return this.activityService.handleClassAttendanceSideEffects(
      body.userId,
      { id: body.studioId, timezone: body.timezone },
      body.source || 'Admin CheckIn',
    );
  }
}
