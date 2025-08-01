import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { User } from '@pronto-pilates/pronto-database';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { UsersService } from 'src/users/users.service';

@Injectable()
export class UserExistsGuard implements CanActivate {
  constructor(private readonly usersService: UsersService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const createUserDto: CreateUserDto = request.body;

    const userExist: User = await this.usersService.findUserByEmail(
      createUserDto.email,
    );

    if (userExist) {
      throw new BadRequestException(
        'An account already exists with this email address.',
      );
    }

    return true;
  }
}
