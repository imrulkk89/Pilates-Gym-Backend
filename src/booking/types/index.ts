export type WaitlistInfo = {
    booking_id: string;
    waitlist_position: number;
    class_offer_id?: string;
    studio_id?: string;
    user_id?: string;
    is_wait_list_enabled?: boolean;
    wait_list_spaces?: number;
    class_size?: number;
    is_waitlist?: boolean;
    date?: Date;
}