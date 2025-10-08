import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
  Delete,
  HttpStatus,
  HttpCode,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { AuthDto } from './dto/auth.dto';
import { RefreshTokenGuard } from 'src/common/guard/refreshToken.guard';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { UserExistsGuard } from './guards/user-exists.guard';
import { ResetPasswordDto } from './dto/resetPassword.dto';
import { EmailDto } from 'src/users/dto/email.dto';
import * as Sentry from '@sentry/node';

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
  async login(@Body() data: AuthDto) {
    return this.authService.login(data);
  }

  @Post('reset-password/request')
  async requestPasswordReset(@Body() data: { email: string }) {
    return this.authService.requestPasswordReset(data.email);
  }

  @Post('reset-password/complete')
  async resetPassword(@Body() data: ResetPasswordDto) {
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
    Sentry.captureEvent({
      transaction: 'Refresh token request',
      type: 'feedback',
      level: 'log',
      message: 'Refresh token request user',
      extra: {
        user: req.user,
      },
    });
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
