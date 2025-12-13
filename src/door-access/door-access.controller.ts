import {
  Controller,
  Post,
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
import { UnlockDoorValidator } from './helpers/unlock-door-validator.helper';
import { PrismaService } from 'src/prisma/prisma.service';
import { BookingService } from 'src/booking/booking.service';
import { UnlockDoorRequestDto } from './dto/unlock-door-request.dto';

@Controller()
export class DoorAccessController {
  private readonly logger = new Logger(DoorAccessController.name);

  constructor(
    private readonly doorAccessService: DoorAccessService,
    private readonly loggerService: LoggerService,
    private readonly prismaService: PrismaService,
    private readonly bookingService: BookingService,
  ) {}

  /**
   * Unlocks a door for the authenticated user.
   *
   * Deeplink format: app.prontopilates.com/door-open?studio_id={studio_id}
   *
   * @param req - Express request with authenticated user
   * @param res - Express response object
   * @returns UnlockDoorResponse with status and message (httpStatus is set on response, not in payload)
   */
  @UseGuards(AccessTokenGuard)
  @Post('door-open')
  async unlockDoor(
    @Req() req: Request,
    @Body() body: UnlockDoorRequestDto,
    @Res() res: Response,
  ): Promise<void> {
    const userId: string = req.user['sub'];

    const studioId = body.studio_id;
    const doorId = body.door_id;
    const coordinates = body.coordinates;

    this.loggerService.log(this.logger, 'door-open request received', {
      transactionName: 'DoorAccess - unlockDoor',
      context: {
        doorId,
        studioId,
        coordinates,
        userId,
      },
    });

    // Initialize validation helper
    const validator = new UnlockDoorValidator(
      this.prismaService,
      this.loggerService,
      this.logger,
      this.bookingService,
    );

    // Validate required parameters
    const paramError = validator.validateRequiredParameters(
      doorId,
      studioId,
      userId,
    );
    if (paramError) {
      const { httpStatus, ...response } = paramError;
      res.status(httpStatus).json(response);
      return;
    }

    // All validations passed - proceed with unlock
    const responseWithStatus =
      await this.doorAccessService.unlockDoor({
        userId,
        studioId,
        doorId,
        coordinates,
      } as UnlockDoorParams);

    // Extract httpStatus and remove it from the response payload
    const { httpStatus, ...response } = responseWithStatus;
    res.status(httpStatus).json(response);
    return;
  }
}
