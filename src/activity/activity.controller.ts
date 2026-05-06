import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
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
  @Post('admin-check-in-side-effects')
  adminCheckInSideEffects(@Req() req: Request, @Body() body: AdminCheckInDto) {
    const authenticatedSub = req.user?.['sub'] as string | undefined;
    const isAdminBackendRequest = Boolean(req.headers['x-api-key']);

    // Bearer JWT: subject must match the user being checked in. Validated
    // x-api-key (member backend) may check in any userId — same trust model
    // as other JwtOrTokenAuthGuard routes.
    if (
      !isAdminBackendRequest &&
      (!authenticatedSub || authenticatedSub !== body.userId)
    ) {
      throw new ForbiddenException(
        'Authenticated subject does not match the requested user',
      );
    }

    return this.activityService.handleClassAttendanceSideEffects(
      body.userId,
      { id: body.studioId, timezone: body.timezone },
      body.source || 'Admin CheckIn',
    );
  }
}
