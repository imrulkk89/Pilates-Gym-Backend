import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Subscription, User } from '@pronto-pilates/pronto-database';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { RefreshTokenGuard } from 'src/common/guard/refreshToken.guard';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { EmailDto } from 'src/users/dto/email.dto';
import { AuthService } from './auth.service';
import { AuthDto } from './dto/auth.dto';
import { ResetPasswordDto } from './dto/resetPassword.dto';
import { UserExistsGuard } from './guards/user-exists.guard';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @UseGuards(UserExistsGuard)
  @Post('register')
  async register(@Body() createUserDto: CreateUserDto) {
    return this.authService.register(createUserDto);
  }

  @Post('check-email')
  async checkEmail(@Body() emailDto: EmailDto) {
    return this.authService.checkEmail(emailDto);
  }

  @Post('check-invite')
  async checkInviteCode(@Body() data: { inviteCode: string }) {
    return this.authService.checkInviteCode(data.inviteCode);
  }

  @Post('login')
  async login(@Body() data: AuthDto): Promise<{
    accessToken: string;
    refreshToken: string;
    subscription: Subscription;
  }> {
    return this.authService.login(data);
  }

  @Post('reset-password/request')
  async requestPasswordReset(@Body() data: { email: string }) {
    return this.authService.requestPasswordReset(data.email);
  }

  @Post('reset-password/complete')
  async resetPassword(@Body() data: ResetPasswordDto): Promise<User> {
    return this.authService.resetPassword(data);
  }

  @UseGuards(AccessTokenGuard)
  @Get('logout')
  async logout(@Req() req: Request) {
    return this.authService.logout(req.user['sub']);
  }

  @UseGuards(RefreshTokenGuard)
  @Get('refresh')
  refreshTokens(@Req() req: Request) {
    const userEmail = req.user['sub'];
    const refreshToken = req.user['refreshToken'];
    return this.authService.refreshTokens(userEmail, refreshToken);
  }

  @UseGuards(AccessTokenGuard)
  @Delete('remove')
  @HttpCode(HttpStatus.ACCEPTED)
  async removeUser(@Req() req: Request) {
    return this.authService.removeUser(req.user['sub']);
  }
}
