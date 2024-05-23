import { Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PrismaService } from 'src/prisma/prisma.service';
/* import { CreateInvoiceDto } from './dto/create-invoice.dto'; 
import { UpdateInvoiceDto } from './dto/update-invoice.dto'; */

@Injectable()
export class InvoiceService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
  ) {}
  /*  create(createInvoiceDto: CreateInvoiceDto) {
    return 'This action adds a new invoice';
  } */

  findAllTransactions(userId: string) {
    return this.prismaService.invoice.findMany({
      where: { user_id: userId },
      include: {
        user: true,
        transaction: true,
      },
      orderBy: {
        created_at: 'desc',
      },
    });
  }

  findAllPendingTransactions(userId: string) {
    return this.prismaService.invoice.findMany({
      where: { user_id: userId, status: 'payment_due' },
      include: {
        user: true,
      },
      orderBy: {
        created_at: 'desc',
      },
    });
  }

  async getInvoicePdf(invoice_id: string) {
    const { download } = await this.chargebeeService.getInvoicePdf(invoice_id);
    return download;
  }

  /* update(id: number, updateInvoiceDto: UpdateInvoiceDto) {
    return `This action updates a #${id} invoice`;
  }

  remove(id: number) {
    return `This action removes a #${id} invoice`;
  } */
}
