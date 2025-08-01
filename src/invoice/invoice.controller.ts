import { Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { InvoiceService } from './invoice.service';
import { InvoiceWithAllTransactions, InvoiceWithUser } from './types';

@Controller('invoice')
export class InvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  /* @Post()
  create(@Body() createInvoiceDto: CreateInvoiceDto) {
    return this.invoiceService.create(createInvoiceDto);
  } */
  @UseGuards(AccessTokenGuard)
  @Get('/transactions')
  findAllTransactions(
    @Req() req: Request,
  ): Promise<InvoiceWithAllTransactions[]> {
    const userId = req.user['sub'];
    return this.invoiceService.findAllTransactions(userId);
  }

  @UseGuards(AccessTokenGuard)
  @Get('/transactions/pending')
  findAllPendingTransactions(@Req() req: Request): Promise<InvoiceWithUser[]> {
    const userId = req.user['sub'];
    return this.invoiceService.findAllPendingTransactions(userId);
  }

  @UseGuards(AccessTokenGuard)
  @Get('/pdf/:invoice_id')
  getInvoicePdf(@Param('invoice_id') invoice_id: string) {
    return this.invoiceService.getInvoicePdf(invoice_id);
  }

  @UseGuards(AccessTokenGuard)
  @Post('/:invoice_id/retry')
  async retryPayment(@Param('invoice_id') invoice_id: string) {
    return await this.invoiceService.retryPayment(invoice_id);
  }

  /* @Patch(':id')
  update(@Param('id') id: string, @Body() updateInvoiceDto: UpdateInvoiceDto) {
    return this.invoiceService.update(+id, updateInvoiceDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.invoiceService.remove(+id);
  } */
}
