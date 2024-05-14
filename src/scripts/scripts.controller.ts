import { Controller, Get, Res } from '@nestjs/common';
import { Response } from 'express';
import { ScriptsService } from './scripts.service';

@Controller('scripts')
export class ScriptsController {
  constructor(private readonly scriptsService: ScriptsService) {}

  @Get('/widgets/pricing')
  async getPricing(@Res() res: Response) {
    const data = await this.scriptsService.getPricing();
    return res.status(200).type('application/javascript').send(data);
  }
}
