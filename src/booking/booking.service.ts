import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Booking } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { formatDateToStr } from 'src/helpers/datetime';

@Injectable()
export class BookingService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(
    userId: string,
    createBookingDto: CreateBookingDto,
  ): Promise<Booking> {
    if (createBookingDto.is_waitlist) {
      const waitingInfo: any = await this.waitListDetails(
        createBookingDto.class_offer_id,
        createBookingDto.studio_id,
        createBookingDto.date,
      );

      if (!waitingInfo.is_wait_list_enabled)
        throw new HttpException(
          'Waitlist is not enabled!',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );

      if (
        waitingInfo.waitlist_position &&
        waitingInfo.wait_list_spaces === waitingInfo.waitlist_position
      )
        throw new HttpException(
          'Waitlist is full!',
          HttpStatus.EXPECTATION_FAILED,
        );

      if (!waitingInfo.waitlist_position) {
        createBookingDto.waitlist_position = 1;
      } else {
        createBookingDto.waitlist_position = waitingInfo.waitlist_position + 1;
      }

      createBookingDto.is_waitlist = true;
    }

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
            class_type: true,
          },
        },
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

  private async waitListDetails(
    classOfferId: string,
    studioId: string,
    bookingDate: Date,
  ) {
    const formattedDate = formatDateToStr(new Date(bookingDate));
    const result = await this.prismaService.$queryRaw`
      SELECT 
        BK.id as booking_id,
        BK.class_offer_id,
        BK.studio_id,
        BK.user_id,
        BS.is_wait_list_enabled,
        BS.wait_list_spaces,
        BK.is_waitlist,
        BK.waitlist_position,
        BK.date
      FROM 
        public."Booking" AS BK
      JOIN
        public."BookingSettings" AS BS
      ON 
        BS.studio_id = BK.studio_id
      WHERE
        BK.class_offer_id = ${classOfferId} AND
        BK.studio_id = ${studioId} AND
        CAST(BK.date AS DATE) = ${formattedDate}::DATE
      ORDER BY 
        BK.waitlist_position DESC
      LIMIT 1;
      `;

    return result[0];
  }
}
