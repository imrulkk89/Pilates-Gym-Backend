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
    // Increment credits used
    const subscription = await this.prismaService.subscription.update({
      where: { user_id: userId },
      data: {
        credits_used: {
          increment: 1,
        },
      },
      include: { user: true },
    });

    // Record credit history record:
    const creditTransaction = await this.prismaService.creditHistory.create({
      data: {
        amount: 1,
        balance: subscription.user.regular_credits - subscription.credits_used,
        user_id: userId,
      },
    });

    const booking = await this.prismaService.booking.create({
      data: {
        class_offer_id: createBookingDto.class_offer_id,
        studio_id: createBookingDto.studio_id,
        user_id: userId,
        date: createBookingDto.date,
        is_waitlist: createBookingDto.is_waitlist,
        waitlist_position: createBookingDto.waitlist_position,
        credit_history_id: creditTransaction.id,
      },
      include: {
        studio: true,
        class: true,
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
        class: {
          include: {
            class_type: true
          }
        }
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

  async remove(id: string) {
    try {
      const removedBooking = await this.prismaService.booking.delete({
        where: { id },
      });

      // Remove credit record
      await this.prismaService.creditHistory.delete({
        where: { id: removedBooking.credit_history_id },
      });

      // Increment available credits
      await this.prismaService.subscription.update({
        where: { user_id: removedBooking.user_id },
        data: {
          credits_used: {
            decrement: 1,
          },
        },
      });

      return removedBooking;
    } catch (error) {
      const newError: any = new Error('Failed to remove booking');
      newError.original = error;

      throw newError;
    }
  }
}
