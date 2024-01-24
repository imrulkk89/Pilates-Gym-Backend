import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { RegisterUserDTO } from 'src/auth/dto/auth.register.dto';

@Injectable()
export class UsersService {
    constructor(private prismaService: PrismaService){}

    async createUser( userData: RegisterUserDTO): Promise<User> {
        const hashedPassword: string = await bcrypt.hash(userData.password, 10);
        return this.prismaService.user.create({
            data: {
                first_name: userData.first_name,
                last_name: userData.last_name || null,
                email: userData.email,
                phone: userData.phone || null,
                company: userData.company || null,
                password: hashedPassword,
                status: 'active',
                refresh_token: this.generateRefreshToken()
            }
        });
    }

    async findUserById(id: number): Promise<User | null> {
        return this.prismaService.user.findUnique({
          where: { id },
        });
    }
    
    async findUserByUsername(email: string): Promise<User | null> {
        return this.prismaService.user.findUnique({
          where: { email },
        });
    }
    
    async validateUser(email: string, password: string): Promise<User | null> {
        const user = await this.findUserByUsername(email);

        if (!user) {
            throw new NotFoundException('User not found');
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (isPasswordValid) {
            return user;
        }

        return null;
    }

    private generateRefreshToken(): string{
      return 'refresh_token'
    }
}
