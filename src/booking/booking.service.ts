import { Injectable } from '@nestjs/common';
import { Booking } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';

@Injectable()
export class BookingService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(
    userId: string,
    createBookingDto: CreateBookingDto,
  ): Promise<Booking> {
    const booking = await this.prismaService.booking.create({
      data: {
        class_offer_id: createBookingDto.class_offer_id,
        studio_id: createBookingDto.studio_id,
        user_id: userId,
        date: createBookingDto.date,
        is_waitlist: createBookingDto.is_waitlist,
        waitlist_position: createBookingDto.waitlist_position,
      },
      include: {
        studio: true,
        class: true,
      },
    });

    // Increment credits used
    await this.prismaService.subscription.update({
      where: { user_id: userId },
      data: {
        credits_used: {
          increment: 1,
        },
      },
    });

    return booking;
  }

  async findAll(userId: string): Promise<Booking[]> {
    const bookings = await this.prismaService.booking.findMany({
      where: {
        user_id: userId,
      },
      include: {
        studio: true,
        class: true,
      },
    });

    return bookings;
  }

  findOne(id: number) {
    return `This action returns a #${id} booking`;
  }

  update(id: number, updateBookingDto: UpdateBookingDto) {
    return `This action updates a #${id} booking`;
  }

  remove(id: number) {
    return `This action removes a #${id} booking`;
  }
}
