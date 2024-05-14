import { Injectable } from '@nestjs/common';
import { Booking } from '@prisma/client';
import * as moment from 'moment';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { CreateBookingDto } from './dto/create-booking.dto';

@Injectable()
export class BookingService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly creditHistoryService: CreditHistoryService,
    private readonly chargebeeService: ChargebeeService,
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

    // Record credit history record:
    const creditTransaction = await this.creditHistoryService.create({
      amount: -1,
      balance: subscription.user.regular_credits - subscription.credits_used,
      user_id: userId,
      reason: 'booking',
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
        studio: {
          include: { booking_settings: true },
        },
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
        studio: {
          include: { booking_settings: true },
        },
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

  async remove(id: string) {
    try {
      const removedBooking = await this.prismaService.booking.delete({
        where: { id },
        include: {
          user: {
            include: { subscription: true },
          },
        },
      });

      const cancelTime = moment(removedBooking.date).diff(new Date(), 'hours');

      if (cancelTime > 2) {
        // Return credits used
        const subscription = await this.prismaService.subscription.update({
          where: { user_id: removedBooking.user_id },
          data: {
            credits_used: {
              decrement: 1,
            },
          },
          include: { user: true },
        });

        // Update credit record to note booking was cancelled
        await this.creditHistoryService.update(
          removedBooking.credit_history_id,
          {
            reason: 'booking_cancelled',
          },
        );

        // Create new transaction for return
        await this.creditHistoryService.create({
          amount: 1,
          balance:
            subscription.user.regular_credits - subscription.credits_used,
          user_id: removedBooking.user_id,
          reason: 'return',
        });
      } else {
        // Update credit record to note booking was cancelled late
        // Credit is not returned to member
        await this.creditHistoryService.update(
          removedBooking.credit_history_id,
          {
            reason: 'late_cancellation',
          },
        );

        // Check if late fees is enabled for studio
        const studioBookingSettings =
          await this.prismaService.bookingSettings.findUnique({
            where: { studio_id: removedBooking.studio_id },
          });

        if (studioBookingSettings.is_late_cancellation_charged) {
          // IF so, charge fee
          const { invoice } = await this.chargebeeService.createLateFeeCharge(
            removedBooking.user.chargebee_id,
          );

          //create invoice
          await this.prismaService.invoice.create({
            data: {
              chargebee_id: invoice.id,
              user_id: removedBooking.user.id,
              subscription_id: removedBooking.user.subscription.chargebee_id,
              price_ids: ['Late-Cancellation-Fee-AUD'],
              sub_total: invoice.sub_total,
              masked_card_number: removedBooking.user.masked_card_number,
              currency_code: invoice.currency_code,
              date_from: new Date(invoice.line_items[0].date_from * 1000),
              date_to: new Date(invoice.line_items[0].date_to * 1000),
              paid_date: new Date(invoice.paid_at * 1000),
              status: invoice.status,
              description: 'Late Cancellation Fee',
              tax: invoice.tax,
            },
          });
        }
      }

      return removedBooking;
    } catch (error) {
      const newError: any = new Error('Failed to remove booking');
      newError.original = error;

      throw newError;
    }
  }
}
