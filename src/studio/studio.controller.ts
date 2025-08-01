import {
  Body,
  /*  Body, */
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';
import { StudioService } from './studio.service';
import {
  StudioWithDetails,
  StudioWithPeakOffPeakDetails,
  StudioWithPlanSetPrice,
} from './types';
//import { UpdateStudioDto } from './dto/update-studio.dto';
/* import { CreateStudioDto } from './dto/create-studio.dto';
import { UpdateStudioDto } from './dto/update-studio.dto'; */

@Controller('studio')
export class StudioController {
  constructor(private readonly studioService: StudioService) {}

  /* @Post()
  create(@Body() createStudioDto: CreateStudioDto) {
    return this.studioService.create(createStudioDto);
  } */

  @Get()
  findAll(): Promise<StudioWithDetails[]> {
    return this.studioService.findAll();
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
  ): Promise<StudioWithPlanSetPrice | StudioWithPeakOffPeakDetails | null> {
    return this.studioService.findOne(id);
  }

  /*  @Patch(':id')
  update(@Param('id') id: string, @Body() updateStudioDto: UpdateStudioDto) {
    return this.studioService.update(+id, updateStudioDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.studioService.remove(+id);
  } */

  @Get('in/state/:id')
  findAllByState(@Param('id') id: string) {
    return this.studioService.findAllByState(id);
  }

  @UseGuards(AccessTokenGuard)
  @Post('waitlist')
  createWishlist(@Req() req: Request, @Body() body: CreateWaitlistDto) {
    const userId = req.user['sub'];
    return this.studioService.createWaitlist({
      studio_id: body.studio_id,
      user_id: userId,
    });
  }
}
