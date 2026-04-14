import { Request } from 'express';
import { ClassService } from './class.service';
import { ClassController } from './class.controller';
import { UpcomingSlotsQueryDto } from './dto/upcoming-slots-query.dto';
import { freezeTime } from 'test/utils/freeze-time';

type MockClassService = Record<keyof Pick<
  ClassService,
  'getOfferedClass' | 'getOrientationClasses' | 'getVisibleClassTypes' | 'getClassByBookingId' | 'getUpcomingSlots'
>, jest.Mock>;

describe('ClassController', () => {
  let controller: ClassController;
  let classService: MockClassService;

  freezeTime();

  beforeEach(() => {
    classService = {
      getOfferedClass: jest.fn(),
      getOrientationClasses: jest.fn(),
      getVisibleClassTypes: jest.fn(),
      getClassByBookingId: jest.fn(),
      getUpcomingSlots: jest.fn(),
    };

    controller = new ClassController(classService as unknown as ClassService);
  });

  it('findOfferedClass delegates to service with parsed weekday and date', () => {
    controller.findOfferedClass('studio-1', 'MONDAY', '2030-01-07', 'ct-1,ct-2');

    expect(classService.getOfferedClass).toHaveBeenCalledWith(
      'studio-1',
      'MONDAY',
      new Date('2030-01-07'),
      ['ct-1', 'ct-2'],
    );
  });

  it('findOrientationClasses delegates to service', () => {
    controller.findOrientationClasses('studio-1');

    expect(classService.getOrientationClasses).toHaveBeenCalledWith('studio-1');
  });

  it('findClassTypes delegates to service', () => {
    controller.findClassTypes();

    expect(classService.getVisibleClassTypes).toHaveBeenCalled();
  });

  it('getClassByBookingId delegates to service', () => {
    controller.getClassByBookingId('booking-1');

    expect(classService.getClassByBookingId).toHaveBeenCalledWith('booking-1');
  });

  it('getUpcomingSlots extracts userId and delegates query to service', () => {
    const req = { user: { sub: 'user-1' } } as unknown as Request;
    const query: UpcomingSlotsQueryDto = {
      studio_id: 'studio-1',
      start_time: '09:00',
      class_type_id: 'ct-1',
      week_day: 'MONDAY',
    };

    controller.getUpcomingSlots(query, req);

    expect(classService.getUpcomingSlots).toHaveBeenCalledWith(
      'studio-1',
      '09:00',
      'ct-1',
      'MONDAY',
      'user-1',
    );
  });
});
