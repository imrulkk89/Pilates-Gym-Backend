import { Prisma, Booking, HomeStudio, BookingSettings, User, Subscription, ChargebeeInfo } from '@prisma/client';

export type WaitlistInfo = {
    booking_id: string;
    waitlist_position: number;
    class_id?: string;
    studio_id?: string;
    user_id?: string;
    is_wait_list_enabled?: boolean;
    wait_list_spaces?: number;
    class_size?: number;
    is_waitlist?: boolean;
    date?: Date;
}

export type BookingInfo = Prisma.BookingGetPayload<{
    include: {
      studio: { include: { booking_settings: true } },
      user: {
        include: {
          subscription: { include: { chargebee: true } },
        },
      },
      class: { include: { class_type: true } },
      activity: true,
    },
  }>;

  export type PromotedBookingInfo = Prisma.BookingGetPayload<{
    include: {
      studio: true,
      user: {
        include: { subscription: { include: { chargebee: true } } },
      },
      class: {
        include: { class_type: true },
      },
    },
  }>;

  export type RefundInfo = {
    isLateCancellation?: boolean,
    isWaitlistPromoted?: boolean,
    bookingInfo: BookingInfo | PromotedBookingInfo
  }