import { Controller, Get, UseGuards } from '@nestjs/common';
import { FeatureFlag } from 'src/common/decorators/feature-flag.decorator';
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
  @FeatureFlag({
    flagKey: 'activity-metrics',
    defaultValue: false,
    blockWith: '404',
  })
  @Get('metrics')
  getUserActivityMetrics(
    @UserStudio(UserStudioPipe) userWithStudio: UserWithStudio,
  ) {
    return this.activityService.getUserActivityMetrics(userWithStudio);
  }
}
