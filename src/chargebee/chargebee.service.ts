import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateChargebeeInfoDto } from './dto/create-chargebee-info.dto';

@Injectable()
export class ChargebeeService {
    constructor(private readonly prismaService: PrismaService){}

    async updateOrCreateMany(chargebeeInfos: CreateChargebeeInfoDto[]): Promise<void> {
         for(const chargebeeInfo of chargebeeInfos ){
            await this.prismaService.chargebeeInfo.upsert({
                where: { chargebee_id: chargebeeInfo.chargebee_id},
                update: chargebeeInfo,
                create: chargebeeInfo
            })
         }
    }
}
