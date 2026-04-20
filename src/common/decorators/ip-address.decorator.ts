import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

export const IpAddress = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<Request>();
    
    // 1. Check for x-forwarded-for
    const forwardedFor = request.headers['x-forwarded-for'];
    
    if (forwardedFor) {
      // It can be a string (e.g., 'clientIp, proxy1, proxy2') or an array of strings
      const forwardedIps = Array.isArray(forwardedFor)
        ? forwardedFor[0]
        : forwardedFor.split(',')[0]; // The left-most IP is the original client
        
      return forwardedIps?.trim();
    }
    
    // 2. Fallback to standard request IP
    return request.ip || request.socket?.remoteAddress;
  },
);
