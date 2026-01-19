import { DoorUnlockStatusResponseType } from '../types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from '../types/unlock-door-response.interface';
import { HttpStatus } from '@nestjs/common';
import { UNLOCK_WINDOW_MINUTES_BEFORE_START } from './door-access.constants';

/**
 * Maps door unlock status to the native app's expected response format.
 * @param status - The door unlock status
 * @param options - Optional parameters
 * @param options.message - Optional custom message (will use default if not provided)
 * @param options.title - Optional custom title (will use default if not provided)
 * @param options.data - Optional additional data object to include in the response (e.g., { invoiceId: string })
 * @returns Formatted response with HTTP status code (httpStatus is used to set response status, not included in JSON)
 */
export function mapStatusToResponse(
  status: DoorUnlockStatusResponseType,
  options?: {
    message?: string;
    title?: string;
    data?: Record<string, any>;
  },
): UnlockDoorResponseWithHttpStatus {
  const statusMap: Record<
    DoorUnlockStatusResponseType,
    {
      httpStatus: HttpStatus;
      success: boolean;
      msgTitle: string;
      defaultMsgDescription: string;
    }
  > = {
    [DoorUnlockStatusResponseType.opened]: {
      httpStatus: HttpStatus.OK,
      success: true,
      msgTitle: 'Door Opened',
      defaultMsgDescription: 'The door is unlocked. Enjoy your session, have a great class!',
    },
    [DoorUnlockStatusResponseType.no_booking_today]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'No Booking Today',
      defaultMsgDescription: 'We can’t find a class booking for today.',
    },
    [DoorUnlockStatusResponseType.wrong_studio]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'Wrong Studio',
      defaultMsgDescription:
        'You are at the wrong studio. Please check your booking and try again.',
    },
    [DoorUnlockStatusResponseType.early_check_in]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'Check-In Not Open Yet',
      defaultMsgDescription:
        `You can check in closer to your class time. Please return within ${UNLOCK_WINDOW_MINUTES_BEFORE_START} minutes of the start.`,
    },
    [DoorUnlockStatusResponseType.already_checked_in]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'You’re Already Checked In',
      defaultMsgDescription: 'The door is unlocked, and you’re already checked in for today’s class.',
    },
    [DoorUnlockStatusResponseType.not_at_studio]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'Not at the Studio Yet',
      defaultMsgDescription:
        'Check-in works when you’re at the studio entrance. Open maps for directions.',
    },
    [DoorUnlockStatusResponseType.invalid_qr]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'Couldn’t Unlock the Door',
      defaultMsgDescription:
        'That code isn’t valid for this studio. Please try again using the QR by the entrance.',
    },
    [DoorUnlockStatusResponseType.network_error]: {
      httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
      success: false,
      msgTitle: 'Connection Unavailable',
      defaultMsgDescription:
        'Please check your connection and try again.',
    },
    [DoorUnlockStatusResponseType.error]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'Error',
      defaultMsgDescription:
        'An error occurred. Please try again or contact support.',
    },
    [DoorUnlockStatusResponseType.studio_not_found]: {
      httpStatus: HttpStatus.NOT_FOUND,
      success: false,
      msgTitle: 'Studio Not Found',
      defaultMsgDescription: 'Studio was not found.',
    },
    [DoorUnlockStatusResponseType.user_not_found]: {
      httpStatus: HttpStatus.NOT_FOUND,
      success: false,
      msgTitle: 'User Not Found',
      defaultMsgDescription: 'User not found.',
    },
    [DoorUnlockStatusResponseType.membership_expired]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'No Active Membership',
      defaultMsgDescription: 'Reactivate to book and attend classes.',
    },
    [DoorUnlockStatusResponseType.membership_paused]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'Membership Paused',
      defaultMsgDescription: 'Your membership is currently paused. Resume your membership to book and attend classes.',
    },
    [DoorUnlockStatusResponseType.membership_future]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'Membership Not Active Yet',
      defaultMsgDescription: 'Your membership starts in the future. Please contact support for assistance.',
    },
    [DoorUnlockStatusResponseType.payment_due]: {
      httpStatus: HttpStatus.OK,
      success: false,
      msgTitle: 'Payment Overdue',
      defaultMsgDescription: 'Make the payment now to gain access to the studio.',
    },
  };

  const statusInfo = statusMap[status];
  return {
    status,
    httpStatus: statusInfo.httpStatus,
    success: statusInfo.success,
    msgTitle: options?.title || statusInfo.msgTitle,
    msgDescription: options?.message || statusInfo.defaultMsgDescription,
    data: options?.data || {},
  };
}
