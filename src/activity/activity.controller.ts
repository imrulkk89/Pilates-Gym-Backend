import { Controller, Get, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import {
  UserStudio,
  UserStudioPipe,
  UserWithStudio,
} from 'src/common/pipes/user-studio.pipe';
import { ActivityService } from './activity.service';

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
}
