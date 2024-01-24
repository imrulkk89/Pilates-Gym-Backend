import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { User } from '@prisma/client';
import { RegisterUserDTO } from './dto/auth.register.dto';

@Injectable()
export class AuthService {
    constructor(private usersService: UsersService, private jwtService: JwtService){}

    async register(userData: RegisterUserDTO){
        const user: User = await this.usersService.createUser(userData);
        return this.login(user);
    }
    
    async login(user: User) {
        const payload = { sub: user.id, first_name: user.first_name, email: user.email };
        return {
          access_token: this.jwtService.sign(payload),
          refresh_token: user.refresh_token,
        };
    }
}
