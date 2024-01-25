import { Controller, Get } from '@nestjs/common';
import { ChargebeeService } from './chargebee.service';

@Controller('chargebee')
export class ChargebeeController {
  constructor(private readonly chargebeeService: ChargebeeService) {}

  @Get('sync')
  async sync(): Promise<void> {
    return await this.chargebeeService.sync();
  }
}
