import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { BookingService } from '../booking.service';

@Injectable()
export class PastClassGuard implements CanActivate {
  constructor(private bookingService: BookingService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const bookingId: string = request.params.id;

    const booking = await this.bookingService.findById(bookingId);

    if (booking.date < new Date()) {
      throw new ForbiddenException(
        'Unable to remove booking: Class has already started!',
      );
    }

    return true;
  }
}
