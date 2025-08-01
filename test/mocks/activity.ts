import { Activity } from '@pronto-pilates/pronto-database';

export const mockActivity: Activity = {
  id: '123',
  user_id: '123',
  booking_id: '123',
  type: 'booking.created',
  event_name: 'Booked',
  created_at: new Date(),
  event_data: null,
  event_id: null,
  status: null,
};
