import { Injectable } from '@nestjs/common';
import { WeekDay } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class ClassService {
    constructor(private readonly prismaService: PrismaService){}

    async getOfferedClass(studioId: string, weekDay: WeekDay){       
        const classList = await this.prismaService.classOffer.findMany({
            where: {
                schedule: {
                    studio_id: studioId
                },
                week_day: weekDay
            },            
        });
        return classList;
    }
}
