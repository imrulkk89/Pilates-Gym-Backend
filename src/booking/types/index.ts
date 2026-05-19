import { Prisma } from '@prisma/client';

export type UnbookableReason =
  | 'past_class'
  | 'already_booked'
  | 'class_full'
  | 'subscription_ended'
  | 'subscription_paused'
  | 'subscription_canceled'
  | 'pending_changes'
  | 'outstanding_payments';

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
};

export type BookingDetails = Prisma.BookingGetPayload<{
  include: {
    studio: {
      include: { booking_settings: true };
    };
    class: {
      include: {
        class_type: true;
      };
    };
    credit_record: true;
    rating: true;
  };
}> & {
  class: {
    booked_slots: number;
    is_class_full: boolean;
  };
};

export type BookingWithClassAndStudio = Prisma.BookingGetPayload<{
  include: {
    class: { include: { class_type: true } };
    studio: { include: { booking_settings: true } };
  };
}>;

export type BookingWithUserAndClassAndStudio = Prisma.BookingGetPayload<{
  include: {
    user: true;
    class: { include: { class_type: true } };
    studio: { include: { booking_settings: true } };
  };
}>;

export type BookingWithUserAndStudio = Prisma.BookingGetPayload<{
  include: {
    user: {
      include: {
        subscription: { include: { chargebee: true } };
      };
    };
    studio: { include: { booking_settings: true } };
  };
}>;

export type BookingWithUserAndStudioAndState = Prisma.BookingGetPayload<{
  include: {
    user: true;
    studio: { include: { booking_settings: true; state: true } };
  };
}>;
