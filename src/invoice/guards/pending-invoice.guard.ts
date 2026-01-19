import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { InvoiceService } from 'src/invoice/invoice.service';
import { CustomHttpException } from 'src/common/exceptions/custom-http.exception';
import { SubscriptionErrorCode } from 'src/subscriptions/constants/error-codes.enum';

@Injectable()
export class PendingInvoiceGuard implements CanActivate {
  constructor(private readonly invoiceService: InvoiceService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const pendingTransactions =
      await this.invoiceService.findAllPendingTransactions(userId);

    if (pendingTransactions.length > 0) {
      throw new CustomHttpException(
        'Forbidden: Payment outstanding.',
        HttpStatus.FORBIDDEN,
        SubscriptionErrorCode.PENDING_INVOICE,
      );
    }
    return true;
  }
}
