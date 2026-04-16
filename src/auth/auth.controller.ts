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
import { DeviceIdDto } from './dto/device-id.dto';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { RequestChallengeDto } from './dto/request-challenge.dto';
import { VerifyChallengeDto } from './dto/verify-challenge.dto';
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

  @UseGuards(AccessTokenGuard)
  @Post('biometric/register')
  @HttpCode(HttpStatus.OK)
  async biometricRegister(@Req() req: Request, @Body() dto: RegisterDeviceDto) {
    const userId = req.user['sub'];
    return this.authService.registerDevice(userId, dto.deviceId);
  }

  @Post('biometric/challenge')
  @HttpCode(HttpStatus.OK)
  async biometricChallenge(@Body() dto: RequestChallengeDto) {
    return this.authService.createBiometricChallenge(dto.deviceId);
  }

  @Post('biometric/verify')
  @HttpCode(HttpStatus.OK)
  async biometricVerify(@Body() dto: VerifyChallengeDto) {
    return this.authService.verifyBiometricChallenge(
      dto.challengeId,
      dto.signature,
      dto.deviceId,
    );
  }

  @UseGuards(AccessTokenGuard)
  @Post('biometric/revoke')
  @HttpCode(HttpStatus.OK)
  async biometricRevoke(@Req() req: Request, @Body() dto: DeviceIdDto) {
    const userId = req.user['sub'];
    return this.authService.revokeDevice(userId, dto.deviceId);
  }
}
