import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { JwtService } from '@nestjs/jwt';

/**
 * Guard for public API endpoints accessed by the next-web frontend.
 * Validates the x-api-key header containing a JWT signed with AUTH_API_JWT_SECRET.
 */
@Injectable()
export class PublicApiGuard implements CanActivate {
  private validToken: string;

  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {
    this.validToken = this.configService.getOrThrow<string>(
      'MEMBER_BACKEND_TOKEN',
    );
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = request.headers['x-api-key'] as string;

    if (!token) {
      throw new UnauthorizedException('Missing API key');
    }

    try {
      const jwtData = await this.jwtService.verifyAsync<{
        apiKeyId: string;
      }>(token, {
        secret: this.configService.getOrThrow('AUTH_API_JWT_SECRET', {
          infer: true,
        }),
      });

      if (jwtData.apiKeyId !== this.validToken) {
        throw new Error('Invalid api token');
      }

      return true;
    } catch (error) {
      throw new UnauthorizedException('Invalid API key');
    }
  }
}
