import { BookingController } from './booking.controller';
import {
  buildAdminCreateBookingDto,
  buildCreateBookingDto,
} from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';

describe('BookingController', () => {
  let controller: BookingController;
  let bookingService: {
    create: jest.Mock;
    findAll: jest.Mock;
    findById: jest.Mock;
    removeSingleBooking: jest.Mock;
    adminBookingCreate: jest.Mock;
    removeBookingsBetweenDates: jest.Mock;
    bulkCreate: jest.Mock;
    updateCalendarEventId: jest.Mock;
  };

  freezeTime();

  beforeEach(() => {
    bookingService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findById: jest.fn(),
      removeSingleBooking: jest.fn(),
      adminBookingCreate: jest.fn(),
      removeBookingsBetweenDates: jest.fn(),
      bulkCreate: jest.fn(),
      updateCalendarEventId: jest.fn(),
    };

    controller = new BookingController(bookingService as any);
  });

  it('create extracts userId from req.user.sub and delegates to service', () => {
    const req = { user: { sub: 'user-1' } } as any;
    const dto = buildCreateBookingDto();

    controller.create(req, dto);

    expect(bookingService.create).toHaveBeenCalledWith('user-1', dto);
  });

  it('findAll passes query params as options to bookingService.findAll', () => {
    const req = { user: { sub: 'user-1' } } as any;

    controller.findAll(req, 10, 'asc', false, '2030-01-01', '2030-01-31');

    expect(bookingService.findAll).toHaveBeenCalledWith('user-1', {
      limit: 10,
      order: 'asc',
      active: false,
      startDate: '2030-01-01',
      endDate: '2030-01-31',
    });
  });

  it('findOne delegates to bookingService.findById', () => {
    controller.findOne('booking-1');

    expect(bookingService.findById).toHaveBeenCalledWith('booking-1');
  });

  it('updateCalendarEvent extracts userId and delegates to service', () => {
    const req = { user: { sub: 'user-1' } } as any;

    controller.updateCalendarEvent(req, 'booking-1', {
      calendar_event_id: 'event-abc',
    });

    expect(bookingService.updateCalendarEventId).toHaveBeenCalledWith(
      'user-1',
      'booking-1',
      'event-abc',
    );
  });

  it('remove delegates to bookingService.removeSingleBooking', () => {
    controller.remove('booking-1');

    expect(bookingService.removeSingleBooking).toHaveBeenCalledWith(
      'booking-1',
    );
  });

  it('adminCreate delegates to bookingService.adminBookingCreate', () => {
    const dto = buildAdminCreateBookingDto();

    controller.adminCreate(dto);

    expect(bookingService.adminBookingCreate).toHaveBeenCalledWith(dto);
  });

  it('removeAfterDate extracts userId and delegates dto fields to service', () => {
    const req = { user: { sub: 'user-1' } } as any;
    const dto = {
      start_date: new Date('2030-01-01T00:00:00.000Z'),
      end_date: new Date('2030-01-31T00:00:00.000Z'),
      timezone: 'Australia/Sydney',
    };

    controller.removeAfterDate(req, dto as any);

    expect(bookingService.removeBookingsBetweenDates).toHaveBeenCalledWith(
      'user-1',
      dto.start_date,
      dto.end_date,
      dto.timezone,
    );
  });

  it('should extract userId and delegate bookings array to bulkCreate', async () => {
    const req = { user: { sub: 'user-1' } } as any;
    const dto = {
      bookings: [
        buildCreateBookingDto({ class_id: 'class-1' }),
        buildCreateBookingDto({ class_id: 'class-2' }),
      ],
    };

    await controller.bulkCreate(req, dto as any);

    expect(bookingService.bulkCreate).toHaveBeenCalledWith(
      'user-1',
      dto.bookings,
    );
  });
});
