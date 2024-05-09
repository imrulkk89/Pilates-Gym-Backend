(async ({ scriptSrc, redirectUrl }) => {
  if (!scriptSrc) return;

  const baseUrl = new URL(scriptSrc).origin;
  const div = document.getElementById('pronto-pricing-widget-target');

  if (!div) return;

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

  const selectedPlan = categorizedPlans[selectedPeriod];

  const priceElTemplate = document.querySelector('template');

  selectedPlan.plans.map((plan) => {
    const roaming = selectedPlan.addons[0];

    const planEl = priceElTemplate.content.cloneNode(true);
    const planHTML = planEl as HTMLElement; // TypeScript requirement

    // Update Plan name
    planHTML.querySelector('[id=price-name]').textContent = plan.name;

    // Update Plan description
    planHTML.querySelector('[id=price-description]').textContent =
      plan.meta_data.message;

    // Update Plan price
    planHTML.querySelector('[id=price-amount]').textContent =
      `$${plan.price / 100}/${plan.period_unit === 'month' ? 'mo.' : 'yr.'}`;

    // Update Plan class total
    planHTML.querySelector('[id=price-total-class]').textContent =
      `${plan.total_class} Class Credits`;

    // Update Plan class price
    planHTML.querySelector('[id=price-per-class]').textContent =
      `($${plan.class_price} Per Class)`;

    // Update Plan roaming message
    planHTML.querySelector('[id=price-roaming]').textContent = plan.meta_data
      .roaming_included
      ? 'Roaming Included'
      : `Add Roaming for $${roaming.price / 100}/${roaming.period_unit === 'month' ? 'mo.' : 'yr.'}`;

    // Update Plan class price in CTA Button
    planHTML.querySelector('[id=price-per-class-cta]').textContent =
      `($${plan.class_price} Per Class)`;

    // Change CTA URL
    const cta = planHTML.querySelector('[id=price-cta]') as HTMLAnchorElement;
    cta.href = redirectUrl;

    div.appendChild(planEl);
  });

  const style = document.querySelector('style');
  style.sheet.insertRule(
    '#price-cta:hover { background-color: #F69174 !important }',
    style.sheet.cssRules.length,
  );
})({
  scriptSrc: document.currentScript?.getAttribute('src'),
  redirectUrl: document.currentScript?.dataset.redirectUrl,
});
