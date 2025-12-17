import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { PublicService } from './public.service';
import { PublicApiGuard } from './guards/public-api.guard';

/**
 * Controller for public API endpoints accessed by the next-web frontend.
 * All endpoints require a valid x-api-key header.
 */
@Controller('public')
@UseGuards(PublicApiGuard)
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  /**
   * Get the default schedule template.
   * Used by the public /classes page to display the general class schedule.
   */
  @Get('/schedule-templates/default')
  async getDefaultScheduleTemplate() {
    return this.publicService.getDefaultScheduleTemplate();
  }

  /**
   * Get the ongoing class schedule for a specific studio.
   * Can lookup by studio ID (path param) or CMS page slug (query param).
   *
   * Examples:
   * - GET /public/studio/123/schedule - by studio ID
   * - GET /public/studio/schedule?slug=applecross - by CMS page slug
   */
  @Get('/studio/:studioId/schedule')
  async getStudioOngoingScheduleById(@Param('studioId') studioId: string) {
    return this.publicService.getStudioOngoingSchedule(studioId);
  }

  @Get('/studio/schedule')
  async getStudioOngoingScheduleBySlug(@Query('slug') slug: string) {
    return this.publicService.getStudioOngoingSchedule(undefined, slug);
  }
}
