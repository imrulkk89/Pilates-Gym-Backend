import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class JwtOrTokenAuthGuard
  extends AuthGuard('jwt')
  implements CanActivate
{
  private validToken: string;

  constructor(private configService: ConfigService) {
    super();
    this.validToken = this.configService.get<string>('CLIENT_BACKEND_TOKEN');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.headers['authorization'];
    const token = authHeader?.split(' ')[1];

    // Check for valid predefined token
    if (token && token === this.validToken) {
      request.user = {
        sub: request.body['userId'],
      };
      return true;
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
