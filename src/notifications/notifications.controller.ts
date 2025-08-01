import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Notification } from '@pronto-pilates/pronto-database';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @UseGuards(AccessTokenGuard)
  @Get('')
  async getUserNotifications(
    @Req() req: Request,
    @Query('is_read') isRead?: boolean,
    @Query('limit') limit?: number,
  ): Promise<Notification[]> {
    const userId = req.user['sub'];
    return await this.notificationsService.findByUserId(userId, {
      isRead,
      limit,
    });
  }

  @UseGuards(AccessTokenGuard)
  @Post(':id/read')
  async markNotificationAsRead(
    @Req() req: Request,
    @Param('id') id: string,
  ): Promise<Notification> {
    const userId = req.user['sub'];
    return await this.notificationsService.markAsRead(userId, id);
  }
}
