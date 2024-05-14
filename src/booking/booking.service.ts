import { Injectable } from '@nestjs/common';
import { Booking } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import * as moment from 'moment';

@Injectable()
export class BookingService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly socketLabsService: SocketlabsService,
  ) {}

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

    const creditBalance =
      subscription.user.regular_credits - subscription.credits_used;

    // Record credit history record:
    const creditTransaction = await this.prismaService.creditHistory.create({
      data: {
        amount: 1,
        balance: creditBalance,
        user_id: userId,
      },
    });

    // Send email for no credits if needed
    if (creditBalance === 0) {
      const options = {
        subject: 'No Class Credits Remaining',
        templateId: 4,
        fromEmail: 'team@notifications.prontopilates.com',
        fromName: 'Pronto Pilates Team',
        bcc: 'hello@prontopilates.com',
        mergeData: {
          member_first_name: subscription.user.first_name,
        },
      };

      await this.socketLabsService.sendEmail(subscription.user.email, options);
    }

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
        class: {
          include: { class_type: true },
        },
      },
    });

    // Send booking confirm email
    const options = {
      subject: `${booking.class.class_type.name} Class Confirmed!`,
      templateId: 3,
      fromEmail: 'team@notifications.prontopilates.com',
      fromName: 'Pronto Pilates Team',
      mergeData: {
        member_first_name: subscription.user.first_name,
        cta_link: 'http://localhost:3030/my-classes',
        event_name: `${booking.class.class_type.name} Class`,
        event_start: `${moment(booking.date).format('Do dddd')} at ${moment(booking.date).format('LT')}`,
      },
    };

    await this.socketLabsService.sendEmail(subscription.user.email, options);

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
          include: { class_type: true },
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
        include: {
          studio: true,
          user: true,
        },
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

      // Send booking cancellation email
      const options = {
        subject: 'You have successfully cancelled your booking',
        templateId: 5,
        fromEmail: 'team@notifications.prontopilates.com',
        fromName: 'Pronto Pilates Team',
        mergeData: {
          member_first_name: removedBooking.user.first_name,
          studio: removedBooking.studio.name,
          date_time: moment(removedBooking.date).format('LT Do dddd'),
        },
      };

      await this.socketLabsService.sendEmail(
        removedBooking.user.email,
        options,
      );

      return removedBooking;
    } catch (error) {
      const newError: any = new Error('Failed to remove booking');
      newError.original = error;

      throw newError;
    }
  }
}
