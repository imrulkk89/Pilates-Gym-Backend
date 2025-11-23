import { DoorUnlockStatusResponseType } from '../types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from '../types/unlock-door-response.interface';
import { HttpStatus } from '@nestjs/common';

/**
 * Maps door unlock status to the native app's expected response format.
 * @param status - The door unlock status
 * @param message - Optional custom message (will use default if not provided)
 * @returns Formatted response with HTTP status code (httpStatus is used to set response status, not included in JSON)
 */
export function mapStatusToResponse(
  status: DoorUnlockStatusResponseType,
  message?: string,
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
      defaultMsgDescription: 'You can get in now',
    },
    [DoorUnlockStatusResponseType.no_booking_today]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'No Booking',
      defaultMsgDescription:
        'You must have a booking within the next 15 minutes to unlock the door.',
    },
    [DoorUnlockStatusResponseType.wrong_studio]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'Wrong Studio',
      defaultMsgDescription:
        'This door does not belong to the specified studio. Please contact support for assistance.',
    },
    [DoorUnlockStatusResponseType.early_check_in]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'Too Early',
      defaultMsgDescription:
        'You are trying to check in too early. Please wait until your booking time.',
    },
    [DoorUnlockStatusResponseType.late_check_in]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'Too Late',
      defaultMsgDescription:
        'All your bookings for today have passed. You can only unlock the door within 15 minutes of your booking time.',
    },
    [DoorUnlockStatusResponseType.already_checked_in]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'Already Checked In',
      defaultMsgDescription: 'You have already checked in for this booking.',
    },
    [DoorUnlockStatusResponseType.not_at_studio]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'Not at Studio',
      defaultMsgDescription:
        'You must be at the studio location to unlock the door.',
    },
    [DoorUnlockStatusResponseType.invalid_qr]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'Invalid QR Code',
      defaultMsgDescription:
        'The QR code or door identifier is invalid. Please try again or contact support.',
    },
    [DoorUnlockStatusResponseType.network_error]: {
      httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
      success: false,
      msgTitle: 'Network Error',
      defaultMsgDescription:
        'A network error occurred. Please check your connection and try again.',
    },
    [DoorUnlockStatusResponseType.error]: {
      httpStatus: HttpStatus.BAD_REQUEST,
      success: false,
      msgTitle: 'Error',
      defaultMsgDescription:
        'An error occurred. Please try again or contact support.',
    },
  };

  const statusInfo = statusMap[status];
  return {
    status,
    httpStatus: statusInfo.httpStatus,
    success: statusInfo.success,
    msgTitle: statusInfo.msgTitle,
    msgDescription: message || statusInfo.defaultMsgDescription,
  };
}
