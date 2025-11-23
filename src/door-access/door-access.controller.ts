import {
  Controller,
  Post,
  Query,
  Req,
  UseGuards,
  Logger,
  Body,
  Res,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { DoorAccessService } from './door-access.service';
import { UnlockDoorParams } from './types/unlock-door-params.interface';
import { LoggerService } from 'src/common/lib/logger.service';
import { UnlockDoorResponse } from './types/unlock-door-response.interface';
import { DoorUnlockStatusResponseType } from './types/door-unlock-status-response-type.enum';
import { mapStatusToResponse } from './helpers/unlock-door-response.helper';

@Controller()
export class DoorAccessController {
  private readonly logger = new Logger(DoorAccessController.name);

  constructor(
    private readonly doorAccessService: DoorAccessService,
    private readonly loggerService: LoggerService,
  ) {}

  /**
   * Unlocks a door for the authenticated user.
   *
   * Deeplink format: app.prontopilates.com/door-open?studio_id={studio_id}
   *
   * @param studioId - Studio ID from query parameter
   * @param req - Express request with authenticated user
   * @param res - Express response object
   * @returns UnlockDoorResponse with status and message (httpStatus is set on response, not in payload)
   */
  @UseGuards(AccessTokenGuard)
  @Post('door-open')
  async unlockDoor(
    @Query('studio_id') studioIdQueryParam: string,
    @Req() req: Request,
    @Body() body: { door_id: string; studio_id: string },
    @Res() res: Response,
  ): Promise<void> {
    const studioId = body.studio_id || studioIdQueryParam;
    const doorId = body.door_id;

    if (!doorId || !studioId) {
      const userId: string = req.user?.['sub'] || 'unknown';

      this.loggerService.warn(
        this.logger,
        `Missing required parameters for door unlock. userId: ${userId}, studioId: ${studioId || 'missing'}, doorId: ${doorId || 'missing'}`,
        {
          transactionName: 'DoorAccess - missing parameters',
          context: {
            unlock: {
              userId,
              studioId: studioId || 'missing',
              doorId: doorId || 'missing',
              endpoint: 'door-open',
            },
          },
        },
      );

      const responseWithStatus = mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        !doorId
          ? 'door_id is required in body'
          : 'studio_id query parameter is required',
      );

      // Extract httpStatus and remove it from the response payload
      const { httpStatus, ...response } = responseWithStatus;
      res.status(httpStatus).json(response);
      return;
    }

    const userId: string = req.user['sub'];

    const unlockParams: UnlockDoorParams = {
      userId,
      studioId,
      doorId,
    };

    const responseWithStatus =
      await this.doorAccessService.unlockDoor(unlockParams);
    // Extract httpStatus and remove it from the response payload
    const { httpStatus, ...response } = responseWithStatus;
    res.status(httpStatus).json(response);
  }
}
