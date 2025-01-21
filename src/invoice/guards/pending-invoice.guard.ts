import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InvoiceService } from 'src/invoice/invoice.service';

@Injectable()
export class PendingInvoiceGuard implements CanActivate {
  constructor(private readonly invoiceService: InvoiceService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const pendingTransactions =
      await this.invoiceService.findAllPendingTransactions(userId);

    if (pendingTransactions.length > 0) {
      throw new ForbiddenException('Forbidden: Payment outstanding.');
    }
    return true;
  }
}
