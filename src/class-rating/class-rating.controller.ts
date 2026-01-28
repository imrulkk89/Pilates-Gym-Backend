import { Body, Controller, UseGuards, Post, Req } from '@nestjs/common';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { ClassRatingService } from './class-rating.service';
import { CreateClassRatingDto } from './dto/create-class-rating.dto';
import { RequestSupportFollowUpDto } from './dto/request-support-follow-up.dto';
import { Request } from 'express';

@Controller('rate-class')
export class ClassRatingController {
    constructor(private readonly classRatingService: ClassRatingService) {}

    @UseGuards(AccessTokenGuard)
    @Post()
    create(@Req() req: Request, @Body() createClassRatingDto: CreateClassRatingDto) {
        const userId = req.user['sub'];
        return this.classRatingService.create(userId, createClassRatingDto);
    }

    @UseGuards(AccessTokenGuard)
    @Post('request-support-follow-up')
    requestSupportFollowUp(@Req() req: Request, @Body() requestSupportFollowUpDto: RequestSupportFollowUpDto) {
        const userId = req.user['sub'];
        return this.classRatingService.requestSupportFollowUp(userId, requestSupportFollowUpDto);
    }
}
