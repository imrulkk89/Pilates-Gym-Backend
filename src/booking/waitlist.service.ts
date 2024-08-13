import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { format } from 'date-fns';
import { WaitlistInfo } from './types';

@Injectable()
export class WaitlistService {
  private waitlist: WaitlistInfo[] = [];

  constructor(private readonly prismaService: PrismaService) {}

  addWaitlistBooking(booking_id: string, waitlist_position: number) {
    const newBooking = { booking_id, waitlist_position };
    const tempWaitlist: WaitlistInfo[] = [...this.waitlist, newBooking];
    tempWaitlist.sort((a, b) => a.waitlist_position - b.waitlist_position);
    this.waitlist = [];
    this.waitlist = tempWaitlist.map((item: WaitlistInfo) => { return {...item}});
    //this.waitlist.sort((a, b) => a.waitlist_position - b.waitlist_position);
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
}
