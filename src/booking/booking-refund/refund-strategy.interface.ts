import { BookingInfo, RefundInfo } from '../types';

export interface RefundStrategy {
    refund(bookingInfo: BookingInfo): Promise<RefundInfo>;
}