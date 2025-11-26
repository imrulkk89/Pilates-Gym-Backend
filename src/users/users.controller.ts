import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { User } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { UserResponseDto } from './dto/response/user-response.dto';
import { UpdateUserDTO } from './dto/update-user.dto';
import { UserTokenDto } from './dto/user-token.dto';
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
    const { accept_terms_privacy, ...updateData } = body; // removing accept_terms_privacy as it's only needed during signup
    
    if(updateData.birth_date){
      updateData.birth_date = new Date(updateData.birth_date);
    }

    const result: User = await this.usersService.update(userId, updateData);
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
}
