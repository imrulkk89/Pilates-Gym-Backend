import { Subscription } from './subscription';

export type Chargebee = {
  subscription: Subscription;
};

enum RefundReasonCode {
  WRITE_OFF = 'write_off',
  SUBSCRIPTION_CHANGE = 'subscription_change',
  SUBSCRIPTION_CANCELLATION = 'subscription_cancellation',
  SUBSCRIPTION_PAUSE = 'subscription_pause',
  CHARGEBACK = 'chargeback',
  PRODUCT_UNSATISFACTORY = 'product_unsatisfactory',
  SERVICE_UNSATISFACTORY = 'service_unsatisfactory',
  ORDER_CHANGE = 'order_change',
  ORDER_CANCELLATION = 'order_cancellation',
  WAIVER = 'waiver',
  OTHER = 'other',
  fraudulent = 'fraudulent',
}

export { Subscription, RefundReasonCode };
