import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { format } from 'date-fns';
import { WaitlistInfo } from './types';
import { Booking } from '@prisma/client';

@Injectable()
export class WaitlistService {
  private waitlist: WaitlistInfo[] = [];

  constructor(private readonly prismaService: PrismaService) {}

  addWaitlistBooking(booking_id: string, waitlist_position: number) {
    const newBooking = { booking_id, waitlist_position };
    this.waitlist.push(newBooking);
    this.waitlist.sort((a, b) => a.waitlist_position - b.waitlist_position);
    this.updateWaitlistPositions();
  }

  private updateWaitlistPositions() {
    for (let i = 0; i < this.waitlist.length; i++) {
      this.waitlist[i].waitlist_position = i + 1;
    }
  }

  getInOrderedWaitlist(): WaitlistInfo[] {
    return this.waitlist;
  }

  async getCurrentWaitlist(
    classId: string,
    studioId: string,
    bookingDate: Date,
  ): Promise<WaitlistInfo[]> {
    const formattedDate = format(bookingDate, 'yyyy-MM-dd');
    return await this.prismaService.$queryRaw`
            SELECT 
                BK.id AS booking_id,        
                BK.waitlist_position
            FROM 
                public."Booking" AS BK
            JOIN
                public."BookingSettings" AS BS
            ON 
                BS.studio_id = BK.studio_id
            WHERE
                BK.class_id = ${classId}
                AND BK.studio_id = ${studioId} 
                AND CAST(BK.date AS DATE) = ${formattedDate}::DATE
                AND BK.is_waitlist = true
            ORDER BY 
                BK.waitlist_position ASC;`;
  }

  async waitListDetails(
    classId: string,
    studioId: string,
    bookingDate: Date,
  ) {
    const formattedDate = format(bookingDate, 'yyyy-MM-dd');
    const result = await this.prismaService.$queryRaw`
      SELECT 
        BK.id as booking_id,
        BK.class_id,
        BK.studio_id,
        BK.user_id,
        BS.is_wait_list_enabled,
        BS.wait_list_spaces,
        CI.class_size,
        BK.is_waitlist,
        BK.waitlist_position,
        BK.date,
        CAST(
          COALESCE(
            (
              SELECT COUNT(*)
              FROM public."Booking" AS BKT
              WHERE BKT.class_id = ${classId}
                AND BKT.studio_id = ${studioId}
                AND BKT.deleted_at IS NULL
                AND CAST(BKT.date AS DATE) = ${formattedDate}::DATE
            ),
            0
          ) AS INTEGER
        ) AS booked_slots
      FROM 
        public."Booking" AS BK
      JOIN
        public."BookingSettings" AS BS
      ON 
        BS.studio_id = BK.studio_id
      JOIN
        public."ClassInstance" AS CI
      ON 
        CI.id = BK.class_id
      WHERE
        BK.class_id = ${classId} AND
        BK.studio_id = ${studioId} AND
        BK.deleted_at IS NULL AND
        CAST(BK.date AS DATE) = ${formattedDate}::DATE
      ORDER BY 
        BK.waitlist_position DESC NULLS LAST
      LIMIT 1;
      `;

    return result[0];
  }

  async deqeueWaitList(removedBookingInfo: Booking, date: string): Promise<Booking[]> {

      const result: Booking[] = await this.prismaService.$queryRaw`
          SELECT 
            id,
            user_id
          FROM 
            public."Booking"
          WHERE
            is_waitlist = true
            AND deleted_at IS NULL
            AND class_id = ${removedBookingInfo.class_id} 
            AND studio_id = ${removedBookingInfo.studio_id} 
            AND CAST(date AS DATE) = ${date}::DATE
          ORDER BY 
            waitlist_position ASC;
        `;
      
      return result;
  }

  async removeFromWaitlist(removedBooking: Booking) {
    const existingWaitlist: WaitlistInfo[] =
      await this.getCurrentWaitlist(
        removedBooking.class_id,
        removedBooking.studio_id,
        removedBooking.date,
      );

    existingWaitlist.forEach((item: WaitlistInfo) => {
      this.addWaitlistBooking(
        item.booking_id,
        item.waitlist_position,
      );
    });

    const orderedWaitlst: WaitlistInfo[] =
      this.getInOrderedWaitlist();

    orderedWaitlst.forEach(async (item: WaitlistInfo) => {
      await this.prismaService.booking.update({
        where: { id: item.booking_id },
        data: {
          waitlist_position: item.waitlist_position,
        },
      });
    });

    return removedBooking;
  }
}
