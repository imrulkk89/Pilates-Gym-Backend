(async ({ scriptSrc }) => {
  const baseUrl = new URL(scriptSrc).origin;
  const div = document.getElementById('pronto-pricing-widget-target');

  const allPlans = await fetch(`${baseUrl}/chargebee/plan-list`).then((res) =>
    res.json(),
  );

  const categorizedPlans = {
    monthly: { plans: [], addons: [] },
    annual: { plans: [], addons: [] },
  };

  allPlans.map((plan) => {
    if (plan.period_unit === 'month') {
      if (plan.name === 'Roaming')
        return categorizedPlans.monthly.addons.push(plan);

      return categorizedPlans.monthly.plans.push(plan);
    } else {
      if (plan.name === 'Roaming')
        return categorizedPlans.annual.addons.push(plan);

      return categorizedPlans.annual.plans.push(plan);
    }
  });

  const selectedPeriod = div.dataset.period;

  console.log(selectedPeriod);
})({ scriptSrc: document.currentScript.getAttribute('src') });
