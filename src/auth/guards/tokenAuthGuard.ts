import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class TokenAuthGuard implements CanActivate {
  private validToken: string;

  constructor(private configService: ConfigService) {
    this.validToken = this.configService.get<string>('CLIENT_BACKEND_TOKEN');
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.headers['authorization'];

    // Extract token from "Bearer <token>"
    const token = authHeader?.split(' ')[1];

    if (!token || token !== this.validToken) {
      throw new UnauthorizedException('Invalid or missing token');
    }

    return true; // Allow the request to proceed if token is valid
  }
}
