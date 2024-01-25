import {
  Injectable,
  BadGatewayException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDTO } from './dto/update-user.dto';
import { ChargebeeService } from 'src/chargebee/chargebee.service';

@Injectable()
export class UsersService {
  constructor(
    private prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const chargebeeCustomer =
      await this.chargebeeService.createCustomer(createUserDto);
    if (!chargebeeCustomer)
      throw new BadGatewayException(
        'Can not create Customer in ChargeBee Account',
      );

    const user = await this.prismaService.user.create({
      data: { ...createUserDto },
    });
    return user;
  }

  async findUserById(id: number): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: { id },
    });
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: { email },
    });
  }

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.findUserByEmail(email);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (isPasswordValid) {
      return user;
    }

    return null;
  }

  async update(email: string, updateUserDto: UpdateUserDTO): Promise<User> {
    return this.prismaService.user.update({
      where: { email },
      data: { ...updateUserDto },
    });
  }
}
