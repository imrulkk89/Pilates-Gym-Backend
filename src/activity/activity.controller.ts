import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { FeatureFlag } from "src/common/decorators/feature-flag.decorator";
import { AccessTokenGuard } from "src/common/guard/accessToken.guard";
import { ActivityService } from "./activity.service";

@Controller('activity')
export class ActivityController {
    constructor(private readonly activityService: ActivityService) {}

    @UseGuards(AccessTokenGuard)
    @FeatureFlag({
      flagKey: 'activity-metrics',
      defaultValue: false,
      blockWith: '404'
    })
    @Get('metrics')
    getUserActivityMetrics(@Req() req: Request) {
      const userId: string = req.user['sub'];
      return this.activityService.getUserActivityMetrics(userId)
    }
}