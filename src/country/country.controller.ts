import { Controller, Get, Param } from '@nestjs/common';
import { Country } from '@prisma/client';
import { CountryService } from './country.service';

@Controller('country')
export class CountryController {
  constructor(private readonly countryService: CountryService) {}

  @Get()
  async findAll() {
    return this.countryService.findAll();
  }

  @Get(':id')
  async findById(@Param('id') id: string): Promise<Country | null> {
    return this.countryService.findById(id);
  }
}
