import {
  Body,
  Controller,
  Get,
  Param,
  ParseBoolPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';
import { StudioService } from './studio.service';
import { StudioWithDetailsAndMemberStats } from './types';

@Controller('studio')
export class StudioController {
  constructor(private readonly studioService: StudioService) {}

  @Get()
  findAll(
    @Query('includeArchived', new ParseBoolPipe({ optional: true }))
    includeArchived?: boolean,
  ) {
    return this.studioService.findAll({ includeArchived });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.studioService.findOne(id);
  }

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

  @UseGuards(AccessTokenGuard)
  @Get('in/country')
  findAllByUserCountry(@Req() req: Request): Promise<StudioWithDetailsAndMemberStats[]> {
    const userId = req.user['sub'];
    return this.studioService.findAllStudiosByUserCountry(userId);
  }

  @Get('details/:id')
  getStudioDetails(@Param('id') id: string) {
    return this.studioService.getStudioDetails(id);
  }
}
