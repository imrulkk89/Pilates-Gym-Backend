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
import { Request } from 'express';
import { IpAddress } from 'src/common/decorators/ip-address.decorator';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { RefreshTokenGuard } from 'src/common/guard/refreshToken.guard';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { EmailDto } from 'src/users/dto/email.dto';
import { AuthService } from './auth.service';
import { AuthDto } from './dto/auth.dto';
import { DeviceIdDto } from './dto/device-id.dto';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { RequestChallengeDto } from './dto/request-challenge.dto';
import { ResetPasswordDto } from './dto/resetPassword.dto';
import { VerifyChallengeDto } from './dto/verify-challenge.dto';
import { UserExistsGuard } from './guards/user-exists.guard';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @UseGuards(UserExistsGuard)
  @Post('register')
  async register(
    @IpAddress() ipAddress: string,
    @Body() createUserDto: CreateUserDto,
  ) {
    return this.authService.register(createUserDto, {
      deviceName: createUserDto.deviceName,
      ipAddress,
    });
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
  async login(@IpAddress() ipAddress: string, @Body() data: AuthDto) {
    return this.authService.login(data, {
      deviceName: data.deviceName,
      ipAddress,
    });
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
    const userId = req.user['sub'];
    const sessionId = req.user['sid'];
    return this.authService.logout(userId, sessionId);
  }

  @UseGuards(AccessTokenGuard)
  @Post('logout-all')
  async logoutAll(@Req() req: Request) {
    await this.authService.deleteAllSessions(req.user['sub']);
    return { message: 'All sessions logged out' };
  }

  @UseGuards(RefreshTokenGuard)
  @Get('refresh')
  refreshTokens(@Req() req: Request) {
    const userId = req.user['sub'];
    const sessionId = req.user['sid'];
    const refreshToken = req.user['refreshToken'];
    return this.authService.refreshTokens(userId, sessionId, refreshToken);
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
  async biometricVerify(
    @IpAddress() ipAddress: string,
    @Body() dto: VerifyChallengeDto,
  ) {
    return this.authService.verifyBiometricChallenge(
      dto.challengeId,
      dto.signature,
      dto.deviceId,
      { deviceName: dto.deviceName, ipAddress },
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
