import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { freezeTime } from 'test/utils/freeze-time';
import { PastClassGuard } from './past-class.guard';

describe('PastClassGuard', () => {
  const bookingService = {
    findById: jest.fn(),
  };

  freezeTime();

  const buildExecutionContext = (bookingId = 'booking-1') =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          params: { id: bookingId },
        }),
      }),
    }) as unknown as ExecutionContext;

  let guard: PastClassGuard;

  beforeEach(() => {
    bookingService.findById.mockReset();
    guard = new PastClassGuard(bookingService as any);
  });

  it('returns true when booking date is in the future', async () => {
    bookingService.findById.mockResolvedValue({
      id: 'booking-1',
      date: new Date('2030-01-10T00:00:00.000Z'),
    });

    await expect(guard.canActivate(buildExecutionContext())).resolves.toBe(
      true,
    );
  });

  it('throws ForbiddenException when booking date is in the past', async () => {
    bookingService.findById.mockResolvedValue({
      id: 'booking-1',
      date: new Date('2000-01-10T00:00:00.000Z'),
    });

    const callPromise = guard.canActivate(buildExecutionContext());
    await expect(callPromise).rejects.toBeInstanceOf(ForbiddenException);
    await expect(callPromise).rejects.toThrow(
      'Unable to remove booking: Class has already started!',
    );
  });

  it('returns true when booking date is exactly now and uses request id in lookup', async () => {
    const context = buildExecutionContext('booking-1');
    bookingService.findById.mockResolvedValue({
      id: 'booking-1',
      date: new Date('2030-01-01T00:00:00.000Z'),
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(bookingService.findById).toHaveBeenCalledWith('booking-1');
  });
});
