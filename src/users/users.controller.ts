import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from './users.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { UpdateUserDTO } from './dto/update-user.dto';
import { User } from '@prisma/client';
import { exclude } from 'src/helpers/sanitize';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @UseGuards(AccessTokenGuard)
  @Get()
  async findUser(@Req() req: Request): Promise<User> {
    const userEmail: string = req.user['sub'];
    const result: User = await this.usersService.findUserByEmail(userEmail);
    const sanitizeUser: User = exclude(result, 'password', 'refresh_token');
    return sanitizeUser;
  }

  @UseGuards(AccessTokenGuard)
  @Patch()
  async updateUser(
    @Req() req: Request,
    @Body() body: UpdateUserDTO,
  ): Promise<User> {
    const userEmail = req.user['sub'];
    body.birth_date = new Date(body.birth_date);
    const result: User = await this.usersService.update(userEmail, body);
    const sanitizeUser: User = exclude(result, 'password', 'refresh_token');
    return sanitizeUser;
  }

  @UseGuards(AccessTokenGuard)
  @Patch('/card')
  async updateCard(
    @Req() req: Request,
    @Body() body: UpdateUserDTO,
  ): Promise<User> {
    const userEmail = req.user['sub'];
    return await this.usersService.updateUserCard(userEmail, body);
  }
}
