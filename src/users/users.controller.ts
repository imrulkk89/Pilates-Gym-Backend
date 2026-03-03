import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User, UserClassPreferences, UserMeta } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { UserResponseDto } from './dto/response/user-response.dto';
import { UpsertUserMetaDto } from './dto/upsert-user-meta.dto';
import { UpdateUserDTO } from './dto/update-user.dto';
import { UserTokenDto } from './dto/user-token.dto';
import { UpsertUserPreferencesDto } from './dto/upsert-user-preferences.dto';
import { UserInfoResponsePayload } from './types';

import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @UseGuards(AccessTokenGuard)
  @Get()
  async findUser(@Req() req: Request): Promise<UserResponseDto> {
    const userId: string = req.user['sub'];
    const result: User = await this.usersService.findUserById(userId);
    return plainToInstance(UserResponseDto, result, {
      excludeExtraneousValues: true,
    });
  }

  @Get(':id/user-info')
  findUserInfoById(@Param('id') id: string) {
    return this.usersService.getUserInfoById(id);
  }

  @Get('/invites/:invite_code/info')
  async getUserInviteInfo(
    @Param('invite_code') inviteCode: string,
    @Query('booking_id') bookingId?: string,
  ): Promise<UserInfoResponsePayload> {
    return this.usersService.getUserAndBookingInfoByInviteCode(
      inviteCode,
      bookingId,
    );
  }

  /**
   * @deprecated This HTTP endpoint will be removed after Chargebee sync is migrated to a standalone script.
   */
  @Get('sync/chargebee')
  async syncUsers(): Promise<void> {
    return await this.usersService.syncChargebee();
  }

  @UseGuards(AccessTokenGuard)
  @Patch()
  async updateUser(
    @Req() req: Request,
    @Body() body: UpdateUserDTO,
  ): Promise<UserResponseDto> {
    const userId: string = req.user['sub'];
    if (body.birth_date) {
      body.birth_date = new Date(body.birth_date);
    }
    
    const result: User = await this.usersService.update(userId, body);
    return plainToInstance(UserResponseDto, result, {
      excludeExtraneousValues: true,
    });
  }

  @UseGuards(AccessTokenGuard)
  @Patch('/card')
  async updateCard(
    @Req() req: Request,
    @Body() body: UpdateUserDTO,
  ): Promise<User> {
    const userId = req.user['sub'];
    return await this.usersService.updateUserCard(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Post('/push-token')
  async updateToken(
    @Req() req: Request,
    @Body() body: UserTokenDto,
  ): Promise<User> {
    const userId = req.user['sub'];
    return await this.usersService.updateTokens(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Post('/push-token/remove')
  async removePushToken(
    @Req() req: Request,
    @Body() body: { device_id: string },
  ): Promise<User> {
    const userId = req.user['sub'];
    return await this.usersService.removePushToken(userId, body.device_id);
  }


  @UseGuards(AccessTokenGuard)
  @Patch('preferences')
  async upsertPreferences(
    @Req() req: Request,
    @Body() body: UpsertUserPreferencesDto,
  ): Promise<UserClassPreferences> {
    const userId = req.user['sub'];
    return await this.usersService.upsertPreferences(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('meta')
  async upsertUserMeta(
    @Req() req: Request,
    @Body() body: UpsertUserMetaDto,
  ): Promise<UserMeta> {
    const userId = req.user['sub'];
    return await this.usersService.upsertUserMeta(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Delete('preferences')
  async deletePreferences(@Req() req: Request): Promise<UserClassPreferences> {
    const userId = req.user['sub'];
    return await this.usersService.deletePreferences(userId);
  }

  @UseGuards(AccessTokenGuard)
  @Get('preferences')
  async getPreferences(@Req() req: Request): Promise<UserClassPreferences | null> {
    const userId = req.user['sub'];
    return await this.usersService.getPreferences(userId);
  }
}
