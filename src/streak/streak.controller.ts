import { Controller, ForbiddenException, Get, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { StreakCronService } from './streak-cron.service';
import { StreakService } from './streak.service';

@Controller('streak')
export class StreakController {
  constructor(
    private readonly streakService: StreakService,
    private readonly streakCronService: StreakCronService,
  ) {}
  /**
   * Manually triggers the Monday streak check (freeze / loss evaluation +
   * first-notify enqueue) for all studios.
   *
   * Only available outside production — returns 403 in NODE_ENV=production.
   * Useful for verifying streak state transitions in local and staging without
   * waiting for the real Monday 00:05 cron window.
   */
  @UseGuards(AccessTokenGuard)
  @Get('cron/monday')
  async triggerMondayCron() {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Not available in production');
    }
    await this.streakCronService.runMondayCheckAllStudios();
    return { triggered: 'Monday' };
  }

  /**
   * Manually triggers the Thursday second-notify check for all studios.
   *
   * Only available outside production — returns 403 in NODE_ENV=production.
   * Useful for verifying at-risk user notifications in local and staging without
   * waiting for the real Thursday 00:05 cron window.
   */
  @UseGuards(AccessTokenGuard)
  @Get('cron/thursday')
  async triggerThursdayCron() {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Not available in production');
    }
    await this.streakCronService.runThursdayCheckAllStudios();
    return { triggered: 'Thursday' };
  }
}
