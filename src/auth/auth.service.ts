import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as argon2 from 'argon2';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { UsersService } from 'src/users/users.service';
import { AuthDto } from './dto/auth.dto';

type Token = {
  accessToken: string;
  refreshToken: string;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async signUp(createUserDto: CreateUserDto) {
    //check if user exists
    const userExist: User = await this.usersService.findUserByEmail(
      createUserDto.email,
    );

    if (userExist) {
      throw new BadRequestException('User already exists!');
    }

    //Hash password
    const hashedPassword: string = await this.hashData(createUserDto.password);
    const newUser: User = await this.usersService.create({
      ...createUserDto,
      password: hashedPassword,
    });

    const token: Token = await this.getTokens(newUser.id, newUser.email);
    await this.updateRefreshToken(newUser.email, token.refreshToken);
    return token;
  }

  async signIn(data: AuthDto) {
    //check if user exist or not
    const user = await this.usersService.findUserByEmail(data.email);
    if (!user) throw new BadRequestException('User does not exists!');

    const passwordMatch = await argon2.verify(user.password, data.password);
    if (!passwordMatch) throw new BadRequestException('Password is incorrect!');

    const token: Token = await this.getTokens(user.id, user.email);
    await this.updateRefreshToken(user.email, token.refreshToken);
    return token;
  }

  hashData(data: string) {
    return argon2.hash(data);
  }

  async getTokens(userId: number, email: string) {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: userId,
          email,
        },
        {
          secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
          expiresIn: '15m',
        },
      ),
      this.jwtService.signAsync(
        {
          sub: userId,
          email,
        },
        {
          secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
          expiresIn: '7d',
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
    };
  }

  async updateRefreshToken(email: string, refreshToken: string) {
    const hashedRefreshToken = await this.hashData(refreshToken);
    await this.usersService.update(email, {
      refresh_token: hashedRefreshToken,
    });
  }
}
