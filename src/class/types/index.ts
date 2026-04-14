export type UnbookableReason =
  | 'past_class'
  | 'already_booked'
  | 'class_full'
  | 'subscription_ended'
  | 'subscription_paused'
  | 'subscription_canceled'
  | 'pending_changes'
  | 'outstanding_payments';

export interface BaseClassTemplateRow {
  class_size: number;
  waitlist_seats: number;
  is_wait_list_enabled: boolean;
  booked_slots: number;
  class_id: string;
  schedule_id: string;
  week_day: string;
  start_time: string;
  end_time: string;
  is_peak_class: boolean;
  class_type_id: string;
  name: string;
  description: string;
  image_url: string | null;
  class_level: string;
}

export interface ClassTemplateRow extends BaseClassTemplateRow {
  start_date: Date;
  end_date: Date;
}

export interface ClassInstanceData {
  class_id: string;
  start_time: string;
  end_time: string;
  end_date: Date;
  start_date: Date;
  class_size: number;
  is_deleted: boolean;
  class_template_id: string;
  class_type_id: string;
  name: string;
  description: string;
  image_url: string | null;
  booked_slots: number;
}

export interface ClassEntry extends ClassTemplateRow {
  class_instance_id: string | null;
  class_template_id?: string;
  is_class_full: boolean;
  is_waitlist_full: boolean;
  instance: boolean;
}

export interface EnrichedClassEntry extends ClassEntry {
  is_already_booked: boolean;
  bookable: boolean;
  unbookable_reason: UnbookableReason | null;
}
