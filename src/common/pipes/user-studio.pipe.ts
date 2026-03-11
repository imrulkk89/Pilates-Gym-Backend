import {
  createParamDecorator,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  PipeTransform,
} from '@nestjs/common';
import { HomeStudio } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

export interface UserWithStudio {
  userId: string;
  studio: HomeStudio;
}

@Injectable()
export class UserStudioPipe
  implements PipeTransform<string, Promise<UserWithStudio>>
{
  constructor(private readonly prismaService: PrismaService) {}

  async transform(userId: string): Promise<UserWithStudio> {
    const subscription = await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      include: { studio: true },
    });

    if (!subscription?.studio) {
      throw new HttpException('Studio not found', HttpStatus.NOT_FOUND);
    }

    return {
      userId: userId,
      studio: subscription.studio,
    };
  }
}

/**
 * Parameter decorator that extracts the authenticated user's id (req.user['sub'])
 * and pipes it through UserStudioPipe. Usage: @UserStudio(UserStudioPipe) userWithStudio: UserWithStudio
 */
export const UserStudio = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    return request.user?.['sub'];
  },
);
