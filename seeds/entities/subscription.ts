export default async function makeSubscription(
  user: any,
  subscription: any,
  chargebeeItem: string,
  price_ids: string[],
  studioId: string,
  surveyId: string,
) {
  return {
    chargebee_id: subscription.id,
    survey_id: surveyId,
    studio_id: studioId,
    user_id: user.id,
    item: chargebeeItem,
    price_ids: price_ids,
    start_date: new Date(subscription.current_term_start * 1000),
    end_date: new Date(subscription.current_term_end * 1000),
    credit_start_date: new Date(subscription.current_term_start * 1000),
    credit_end_date: new Date(subscription.current_term_end * 1000),
    next_billing_date: new Date(subscription.next_billing_at * 1000),
    billing_period: 'month',
  };
}
