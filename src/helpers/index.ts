export const bookingReasonPoint = (reason: string) => {
  switch (reason) {
    case 'booking':
      return -1;
    case 'return':
      return 1;
    case 'booking_cancelled':
      return 0;
    case 'class_deleted':
      return -1;
    case 'late_cancellation':
      return -1;
    case 'rescheduled':
      return -1;
  }
};
