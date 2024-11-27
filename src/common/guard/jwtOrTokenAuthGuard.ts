import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class JwtOrTokenAuthGuard
  extends AuthGuard('jwt')
  implements CanActivate
{
  private validToken: string;

  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {
    super();
    this.validToken = this.configService.get<string>('MEMBER_BACKEND_TOKEN');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = request.headers['x-api-key'] as string;

    if (token) {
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

        request.user = {
          sub: request.body['userId'],
        };

        return true;
      } catch (error) {
        throw new UnauthorizedException(error);
      }
    }

    // Check for JWT by delegating to the JWT AuthGuard
    try {
      const jwtAuthResult = await super.canActivate(context);
      return jwtAuthResult as boolean;
    } catch {
      throw new UnauthorizedException('Invalid or missing token');
    }
  }
}
