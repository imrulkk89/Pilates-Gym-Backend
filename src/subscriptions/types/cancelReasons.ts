import { CancelSubscriptionDto } from "../dto/cancel-subscription.dto";

export type EnrichedCancelSubscriptionBody = CancelSubscriptionDto & {
  category_name: string;
  option_name: string;
};