import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
/* import { CreateInvoiceDto } from './dto/create-invoice.dto'; 
import { UpdateInvoiceDto } from './dto/update-invoice.dto'; */

@Injectable()
export class InvoiceService {
  constructor(private readonly prismaService: PrismaService) {}
  /*  create(createInvoiceDto: CreateInvoiceDto) {
    return 'This action adds a new invoice';
  } */

  findAllTransactions(email: string) {
    return this.prismaService.invoice.findMany({
      where: { user_email: email },
      orderBy: {
        paid_date: 'desc',
      },
    });
  }

  findOne(id: number) {
    return `This action returns a #${id} invoice`;
  }

  /* update(id: number, updateInvoiceDto: UpdateInvoiceDto) {
    return `This action updates a #${id} invoice`;
  }

  remove(id: number) {
    return `This action removes a #${id} invoice`;
  } */
}
