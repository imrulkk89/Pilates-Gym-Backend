import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { CreditHistoryService } from './credit-history.service';
import { CreateCreditHistoryDto } from './dto/create-credit-history.dto';
import { UpdateCreditHistoryDto } from './dto/update-credit-history.dto';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';

@Controller('credit-history')
export class CreditHistoryController {
  constructor(private readonly creditHistoryService: CreditHistoryService) {}

  @Post()
  create(@Body() createCreditHistoryDto: CreateCreditHistoryDto) {
    return this.creditHistoryService.create(createCreditHistoryDto);
  }

  @UseGuards(AccessTokenGuard)
  @Get('/status')
  async getAllCreditStatus(@Req() req: Request){
    const userId = req.user['sub'];
    return await this.creditHistoryService.getAllCreditStatus(userId);
  } 

  @UseGuards(AccessTokenGuard)
  @Get()
  findAll(@Req() req: Request) {
    const userId = req.user['sub'];
    return this.creditHistoryService.findAll(userId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.creditHistoryService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateCreditHistoryDto: UpdateCreditHistoryDto,
  ) {
    return this.creditHistoryService.update(id, updateCreditHistoryDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.creditHistoryService.remove(id);
  }
}
