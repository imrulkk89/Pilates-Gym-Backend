import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { AccessTokenGuard } from "src/common/guard/accessToken.guard";
import { ActivityService } from "./activity.service";

@Controller('activity')
export class ActivityController {
    constructor(private readonly activityService: ActivityService) {}

    @UseGuards(AccessTokenGuard)
    @Get('metrics')
    getUserActivityMetrics(@Req() req: Request) {
      const userId: string = req.user['sub'];
      return this.activityService.getUserActivityMetrics(userId)
    }
}