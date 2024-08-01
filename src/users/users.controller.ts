import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from './users.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { UpdateUserDTO } from './dto/update-user.dto';
import { User } from '@prisma/client';
import { UserResponseDto } from './dto/response/user-response.dto';
import { plainToInstance } from 'class-transformer';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @UseGuards(AccessTokenGuard)
  @Get()
  async findUser(@Req() req: Request): Promise<UserResponseDto> {
    const userId: string = req.user['sub'];
    const result: User = await this.usersService.findUserById(userId);
    return plainToInstance(UserResponseDto, result, { excludeExtraneousValues: true });
  }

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
    body.birth_date = new Date(body.birth_date);

    const result: User = await this.usersService.update(userId, body);
    return plainToInstance(UserResponseDto, result, { excludeExtraneousValues: true });      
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
}
