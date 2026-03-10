import { PrismaService } from 'src/prisma/prisma.service';
import { freezeTime } from 'test/utils/freeze-time';
import { WaitlistService } from './waitlist.service';

describe('WaitlistService', () => {
  let service: WaitlistService;
  let prismaService: { $queryRaw: jest.Mock };

  freezeTime();

  beforeEach(() => {
    prismaService = {
      $queryRaw: jest.fn(),
    };
    service = new WaitlistService(prismaService as unknown as PrismaService);
  });

  it('addWaitlistBooking adds entries and keeps positions sequential', () => {
    service.addWaitlistBooking('booking-1', 99);
    service.addWaitlistBooking('booking-2', 99);

    expect(service.getInOrderedWaitlist()).toEqual([
      { booking_id: 'booking-1', waitlist_position: 1 },
      { booking_id: 'booking-2', waitlist_position: 2 },
    ]);
  });

  it('getInOrderedWaitlist returns the current stack order', () => {
    service.addWaitlistBooking('booking-1', 1);

    expect(service.getInOrderedWaitlist()).toEqual([
      { booking_id: 'booking-1', waitlist_position: 1 },
    ]);
  });

  it('emptyWaitlistStack clears all waitlist entries', () => {
    service.addWaitlistBooking('booking-1', 1);
    service.emptyWaitlistStack();

    expect(service.getInOrderedWaitlist()).toEqual([]);
  });

  it('getCurrentWaitlist calls prisma $queryRaw with class and studio IDs', async () => {
    prismaService.$queryRaw.mockResolvedValue([
      { booking_id: 'booking-1', waitlist_position: 1 },
    ]);

    const result = await service.getCurrentWaitlist('class-1', 'studio-1');

    expect(result).toEqual([{ booking_id: 'booking-1', waitlist_position: 1 }]);
    expect(prismaService.$queryRaw).toHaveBeenCalledTimes(1);

    const queryCallArgs = prismaService.$queryRaw.mock.calls[0];
    expect(queryCallArgs[1]).toBe('class-1');
    expect(queryCallArgs[2]).toBe('studio-1');
  });
});
