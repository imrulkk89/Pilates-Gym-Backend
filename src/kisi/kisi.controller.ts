import { Controller, Get } from '@nestjs/common';
import { KisiService } from './kisi.service';

@Controller('kisi')
export class KisiController {
  constructor(private readonly kisiService: KisiService) {}

  @Get('places')
  async places(): Promise<void> {
    return await this.kisiService.request('places');
  }
}
