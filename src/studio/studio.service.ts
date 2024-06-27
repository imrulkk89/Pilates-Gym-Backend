import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
/* import { CreateStudioDto } from './dto/create-studio.dto';
import { UpdateStudioDto } from './dto/update-studio.dto'; */
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';

@Injectable()
export class StudioService {
  constructor(private readonly prismaService: PrismaService) {}

  /*  create(_createStudioDto: CreateStudioDto) {
    return 'This action adds a new studio';
  } */

  findAll() {
    return this.prismaService.homeStudio.findMany({
      include: {
        country: true,
        state: true,
        booking_settings: true,
      },
    });
  }

  findByKisiGroupId(kisiGroupId: string) {
    return this.prismaService.homeStudio.findFirst({
      where: { kisi_group_id: kisiGroupId },
    });
  }

  /*
  findOne(id: number) {
    return `This action returns a #${id} studio`;
  }

  update(id: number, updateStudioDto: UpdateStudioDto) {
    return `This action updates a #${id} studio`;
  }

  remove(id: number) {
    return `This action removes a #${id} studio`;
  } */

  findAllByState(state_id: string) {
    return this.prismaService.homeStudio.findMany({
      where: {
        state_id: state_id,
        OR: [{ isLaunched: true }, { isWaitlisted: true }],
      },
    });
  }

  async createWaitlist(waitlistData: CreateWaitlistDto) {
    const isWaitlisted = await this.prismaService.studioWaitlist.findUnique({
      where: { user_id: waitlistData.user_id },
      include: {
        studio: true,
      },
    });

    if (isWaitlisted) {
      throw new HttpException(
        `You are already waitlisted in ${isWaitlisted.studio.name}`,
        HttpStatus.CONFLICT,
      );
    }
    return this.prismaService.studioWaitlist.create({ data: waitlistData });
  }
}
