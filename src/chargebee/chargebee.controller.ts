import { Controller, Get } from '@nestjs/common';
import { ChargebeeService } from './chargebee.service';
import { ChargebeeInfo } from '@prisma/client';

@Controller('chargebee')
export class ChargebeeController {
  constructor(private readonly chargebeeService: ChargebeeService) {}

  @Get('sync')
  async sync(): Promise<void> {
    return await this.chargebeeService.sync();
  }

  @Get('plan-list')
  async findAll(): Promise<ChargebeeInfo[]> {
    return await this.chargebeeService.findAll();
  }
}
