import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { BookingService } from './booking.service';
import {
  AdminCreateBookingDto,
  CreateBookingDto,
} from './dto/create-booking.dto';
import { BulkCreateBookingDto } from './dto/bulk-create-booking.dto';
import { RemoveBulkBookingDto } from './dto/remove-bulk-booking.dto';
import { RescheduleBookingDto } from './dto/reschedule-booking.dto';
import { UpdateCalendarEventDto } from './dto/update-calendar-event.dto';
import { BookGuard } from './guards/book.guard';
import { PastClassGuard } from './guards/past-class.guard';
import { AuditTimestampPipe } from './pipes/audit-timestamp.pipe';
import { BulkAuditTimestampPipe } from './pipes/bulk-audit-timestamp.pipe';

@Controller('booking')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @UseGuards(AccessTokenGuard, BookGuard)
  @Post()
  @UsePipes(AuditTimestampPipe)
  create(@Req() req: Request, @Body() createBookingDto: CreateBookingDto) {
    const userId = req.user['sub'];
    return this.bookingService.create(userId, createBookingDto);
  }

  @UseGuards(JwtOrTokenAuthGuard)
  @Post('admin-create')
  @UsePipes(AuditTimestampPipe)
  adminCreate(@Body() createAdminBookingDto: AdminCreateBookingDto) {
    return this.bookingService.adminBookingCreate(createAdminBookingDto);
  }

  @UseGuards(AccessTokenGuard)
  @Get()
  findAll(
    @Req() req: Request,
    @Query('limit') limit?: number,
    @Query('order') order?: string,
    @Query('active') active?: boolean,
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
  ) {
    const userId = req.user['sub'];
    const options: any = {};

    if (limit) options.limit = limit;
    if (order) options.order = order;
    // Active is a boolean, so we'd like to know if it is false as well
    if (active !== null && active !== undefined) options.active = active;
    if (startDate && endDate) {
      options.startDate = startDate;
      options.endDate = endDate;
    }
    return this.bookingService.findAll(userId, options);
  }

  @UseGuards(AccessTokenGuard)
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.bookingService.findById(id);
  }

  @UseGuards(AccessTokenGuard)
  @Patch(':id/calendar-event')
  updateCalendarEvent(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateCalendarEventDto,
  ) {
    const userId = req.user['sub'];
    return this.bookingService.updateCalendarEventId(
      userId,
      id,
      dto.calendar_event_id,
    );
  }

  @UseGuards(JwtOrTokenAuthGuard)
  @Post('remove-bulk')
  removeAfterDate(
    @Req() req: Request,
    @Body() removeBulkDto: RemoveBulkBookingDto,
  ) {
    const userId = req.user['sub'];

    return this.bookingService.removeBookingsBetweenDates(
      userId,
      removeBulkDto.start_date,
      removeBulkDto.end_date,
      removeBulkDto.timezone,
    );
  }

  @UseGuards(AccessTokenGuard, PastClassGuard)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.bookingService.removeSingleBooking(id);
  }

  @UseGuards(AccessTokenGuard)
  @Post('bulk-create')
  @UsePipes(BulkAuditTimestampPipe)
  async bulkCreate(
    @Req() req: Request,
    @Body() bulkCreateBookingDto: BulkCreateBookingDto,
  ) {
    const userId = req.user['sub'];
    return this.bookingService.bulkCreate(
      userId,
      bulkCreateBookingDto.bookings,
    );
  }

  @UseGuards(AccessTokenGuard, BookGuard)
  @Post('reschedule')
  @UsePipes(AuditTimestampPipe)
  reschedule(
    @Req() req: Request,
    @Body() rescheduleBookingDto: RescheduleBookingDto,
  ) {
    const userId = req.user['sub'];
    return this.bookingService.rescheduleBooking(userId, rescheduleBookingDto);
  }
}
