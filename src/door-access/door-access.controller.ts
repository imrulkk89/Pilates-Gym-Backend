import {
  Controller,
  Post,
  Query,
  Req,
  UseGuards,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { DoorAccessService } from './door-access.service';
import * as Sentry from '@sentry/nestjs';
import { UnlockDoorParams } from './types/unlock-door-params.interface';

@Controller()
export class DoorAccessController {
  private readonly logger = new Logger(DoorAccessController.name);

  constructor(private readonly doorAccessService: DoorAccessService) {}

  /**
   * Unlocks a door for the authenticated user.
   * 
   * Deeplink format: app.prontopilates.com/door-open?studio_id={studio_id}
   * 
   * @param studioId - Studio ID from query parameter
   * @param req - Express request with authenticated user
   * @returns Success response from door access provider API
   * @throws BadRequestException if validations fail or unlock fails
   */
  @UseGuards(AccessTokenGuard)
  @Post('door-open')
  async unlockDoor(
    @Query('studio_id') studioId: string,
    @Req() req: Request,
  ): Promise<any> {
    if (!studioId) {
      const userId: string = req.user?.['sub'];
      
      this.logger.error(
        `Missing studio_id query parameter for door unlock request. userId: ${userId || 'unknown'}`,
      );

      Sentry.withScope((scope) => {
        scope.setTransactionName('DoorAccess - missing studio_id');
        scope.setContext('unlock', {
          userId: userId || 'unknown',
          endpoint: 'door-open',
        });
        Sentry.captureMessage('Missing studio_id query parameter for door unlock', {
          level: 'warning',
        });
      });

      throw new BadRequestException('studio_id query parameter is required');
    }

    const userId: string = req.user['sub'];

    const unlockParams: UnlockDoorParams = {
      userId,
      studioId,
    };

    return await this.doorAccessService.unlockDoor(unlockParams);
  }
}

