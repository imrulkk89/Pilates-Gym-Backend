(async ({ scriptSrc, redirectUrl, regionId }) => {
  if (!scriptSrc) return;

  if (!regionId) {
    console.error(
      '[Pronto Pricing Widget] Missing required data-region-id attribute on script tag',
    );
    return;
  }

  const baseUrl = new URL(scriptSrc).origin;

  // US Overrides
  const usOverrides = {
    lockInHeader: 'No Contracts',
    plans: {
      'Casual-Plan': {
        credits: 5,
        perClassText: '$12 Per Class',
        perClassTextCta: '($12 Per Class)',
        description:
          'Great for getting started. Most members upgrade as they build momentum.',
        highlightText: null,
      },
      'Enthusiast-Plan': {
        credits: 30,
        perClassText: 'Under $5 Per Class (best value)',
        perClassTextCta: '(Under $5 Per Class)',
        description:
          'For members who love frequent classes and want the best value.',
        highlightText: null,
      },
      'Lifestyle-Plan': {
        credits: 11,
        perClassText: '$7 Per Class',
        perClassTextCta: '($7 Per Class)',
        description:
          'Your weekly rhythm for real and lasting results. Our most popular plan.',
        highlightText: 'Most Popular',
      },
      'Off-Peak-Plan': {
        credits: 11,
        perClassText: '$7 Per Class',
        perClassTextCta: '($7 Per Class)',
        description: 'Perfect for members who visit during off-peak hours',
        highlightText: null,
      },
    },
  };

  // Default text for disabled pricing
  const fallbackText = {
    capacityText: {
      offPeak:
        'Due to overwhelming demand, this studio only has off-peak slots available.',
      none: 'Due to overwhelming demand, this studio is at capacity.',
    },
    waitlistText: {
      offPeak:
        "If you would prefer to be able to attend during peak times (i.e. before 9.30am), you can join a waiting list for peak membership and we'll notify you when a spot becomes available",
      none: '',
    },
  };

  type TrackingParam = { urlParam: string; cookieFallback?: string };

  // Keep in sync with ALLOWED_TRACKING_KEYS in src/auth/auth.service.ts
  const CLICK_ID_PARAMS: TrackingParam[] = [
    { urlParam: 'fbclid' },
    { urlParam: 'fbc', cookieFallback: '_fbc' },
    { urlParam: 'gclid' },
    { urlParam: 'gclsrc' },
    { urlParam: 'dclid' },
    { urlParam: 'ttclid' },
    { urlParam: 'msclkid' },
    { urlParam: 'li_fat_id' },
    { urlParam: 'twclid' },
    { urlParam: 'ScCid' },
    { urlParam: 'epik' },
  ];

  const BROWSER_ID_PARAMS: TrackingParam[] = [
    { urlParam: 'fbp', cookieFallback: '_fbp' },
  ];

  const getCookieValue = (name: string): string | null => {
    try {
      const match = document.cookie.match(
        new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'),
      );
      return match ? decodeURIComponent(match[1]) : null;
    } catch {
      return null;
    }
  };

  // Function for capturing utm tags and landing page
  const getTrackingParams = () => {
    const searchParams = new URLSearchParams(window.location.search);
    const queryStrings = Object.fromEntries(searchParams.entries());

    const utm_params = {};

    Object.keys(queryStrings).forEach((key) => {
      if (key.includes('utm')) utm_params[key] = queryStrings[key];
    });

    if (Object.keys(utm_params).length !== 0) {
      localStorage.setItem('utm_params', JSON.stringify(utm_params));
    }

    const resolveTrackingIds = (
      params: TrackingParam[],
      storageKey: string,
    ) => {
      let existing: Record<string, string> = {};
      try {
        existing = JSON.parse(localStorage.getItem(storageKey) || '{}');
      } catch {
        /* malformed localStorage value — start fresh */
      }
      const ids = { ...existing };

      params.forEach(({ urlParam, cookieFallback }) => {
        const urlValue = queryStrings[urlParam];
        if (urlValue) {
          ids[urlParam] = urlValue;
          return;
        }

        if (cookieFallback) {
          const cookieValue = getCookieValue(cookieFallback);
          if (cookieValue) {
            ids[urlParam] = cookieValue;
          }
        }
      });

      if (Object.keys(ids).length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(ids));
      }
    };

    resolveTrackingIds(CLICK_ID_PARAMS, 'click_ids');
    resolveTrackingIds(BROWSER_ID_PARAMS, 'browser_ids');

    // If we have fbclid but no fbc, construct fbc in the format CAPI expects
    try {
      const clickIds = JSON.parse(localStorage.getItem('click_ids') || '{}');
      if (clickIds.fbclid && !clickIds.fbc) {
        clickIds.fbc = `fb.1.${Date.now()}.${clickIds.fbclid}`;
        localStorage.setItem('click_ids', JSON.stringify(clickIds));
      }
    } catch {
      /* localStorage read/parse failed — skip fbc construction */
    }

    // Track landing page of user - used in Segment identify during "sign up" only.
    if (!localStorage.getItem('first_page')) {
      localStorage.setItem('first_page', window.location.pathname);
    }
  };

  // Function to create custom HREF for CTA button
  const createCtaHref = (plan: any, studio?: any | undefined) => {
    let href = `${redirectUrl}?chargebee_id=${plan.price_id}`;

    // Add studio_id and state_id
    if (studio?.id)
      href += `&region_id=${studio.country_id}&studio_id=${studio.id}&state_id=${studio.state_id}`;

    // Add default regionId, if no studio is found
    if (!studio?.id) {
      href += `&region_id=${regionId}`;
    }

    const landing_url = localStorage.getItem('first_page');
    if (landing_url) href += `&landing_url=${landing_url}`;

    const utmData = localStorage.getItem('utm_params');
    if (utmData) {
      try {
        const utm_params = JSON.parse(utmData);

        Object.keys(utm_params).forEach(
          (key) =>
            (href += `&${encodeURIComponent(key)}=${encodeURIComponent(utm_params[key])}`),
        );
      } catch {
        /* malformed utm_params in localStorage — skip */
      }
    }

    const clickIdData = localStorage.getItem('click_ids');
    if (clickIdData) {
      href += `&click_ids=${encodeURIComponent(clickIdData)}`;
    }

    const browserIdData = localStorage.getItem('browser_ids');
    if (browserIdData) {
      href += `&browser_ids=${encodeURIComponent(browserIdData)}`;
    }

    // Pass Segment anonymous ID to client application
    const segmentAnonymousId = localStorage.getItem('ajs_anonymous_id');
    if (segmentAnonymousId) href += `&ajs_anonymous_id=${segmentAnonymousId}`;

    return href;
  };

  // Function to categorize plans into monthly/annual
  const categorizePlans = (allPlans) => {
    const categorizedPlans = {
      monthly: { plans: [], addons: [] },
      annual: { plans: [], addons: [] },
    };

    allPlans.map((plan) => {
      if (plan.period_unit === 'month') {
        if (plan.item_id === 'Roaming')
          return categorizedPlans.monthly.addons.push(plan);

        return categorizedPlans.monthly.plans.push(plan);
      } else {
        if (plan.item_id === 'Roaming')
          return categorizedPlans.annual.addons.push(plan);

        return categorizedPlans.annual.plans.push(plan);
      }
    });

    return categorizedPlans;
  };

  // Function to handle rendering plan cards using HTML template
  const renderPlanWidgets = (
    categorizedPlans,
    div: HTMLElement,
    period: string,
    region: any | undefined,
    studio?: any | undefined,
    {
      showPeakPlans,
      showOffPeakPlans,
    }: { showPeakPlans?: boolean; showOffPeakPlans?: boolean } = {},
  ) => {
    const selectedPlansByCadence = categorizedPlans[period];
    // Prioritize studio's region over the region passed in the script tag
    const selectedRegion = studio?.country ? studio.country : region;

    const priceElTemplate = document.querySelector('template');

    selectedPlansByCadence.plans
      .sort((a, b) => a.order - b.order)
      .map((plan) => {
        if (!showOffPeakPlans && plan.price_id.includes('Off-Peak')) return;
        if (!showPeakPlans && !plan.price_id.includes('Off-Peak')) return;

        const isEnthusiast = plan.price_id.includes('Enthusiast');

        const isUSRegion = selectedRegion?.country_code === 'US';

        const isRoamingEnabled = selectedRegion?.enable_all_access;

        const roaming = selectedPlansByCadence.addons[0];

        const planEl = priceElTemplate.content.cloneNode(true);
        const planHTML = planEl as HTMLElement; // TypeScript requirement

        // Update Plan popular badge
        const highlightCondition = isUSRegion
          ? usOverrides.plans[plan.item]?.highlightText
          : plan.meta_data.popularity === 'most';

        if (highlightCondition) {
          const popularDiv = planHTML.querySelector('[id=price-popular]');

          const popularText = document.createElement('div');
          Object.assign(popularText.style, {
            borderBottomRightRadius: '0.5rem',
            borderBottomLeftRadius: '0.5rem',
            backgroundColor: '#F04C23',
            paddingRight: '1.5rem',
            paddingLeft: '1.5rem',
            fontSize: '0.875rem',
            lineHeight: '1.25rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            fontStyle: 'italic',
            color: 'white',
          });

          popularText.textContent = isUSRegion
            ? usOverrides.plans[plan.item]?.highlightText
            : 'best results & value';

          popularDiv.appendChild(popularText);
        }

        if (period === 'annual') {
          const lockInEl = planHTML.querySelector(
            '[id=price-lock-in]',
          ) as HTMLElement;
          lockInEl.style.display = 'none';
        }

        if (isUSRegion) {
          const lockInEl = planHTML.querySelector(
            '[id=price-lock-in-header]',
          ) as HTMLElement;
          lockInEl.textContent = usOverrides.lockInHeader;
        }

        if (!isRoamingEnabled) {
          const roamingEl = planHTML.querySelector(
            '[id=price-roaming]',
          ) as HTMLElement;
          roamingEl.style.display = 'none';
        }

        // Update Plan name
        planHTML.querySelector('[id=price-name]').textContent = plan.name;

        // Update Plan description
        planHTML.querySelector('[id=price-description]').textContent =
          isUSRegion
            ? usOverrides.plans[plan.item]?.description
            : plan.meta_data.message;

        // Update Plan price
        planHTML.querySelector('[id=price-amount]').textContent =
          `$${plan.price / 100}/${plan.period_unit === 'month' ? 'mo.' : 'yr.'}`;

        // Update Plan class total
        planHTML.querySelector('[id=price-total-class]').textContent =
          `${plan.total_class} Class Credits`;

        // Update Plan class price
        planHTML.querySelector('[id=price-per-class]').textContent = isUSRegion
          ? usOverrides.plans[plan.item]?.perClassText
          : `${isEnthusiast ? 'Less than ' : ''}$${plan.class_price} Per Class`;

        // Update Plan roaming message
        planHTML.querySelector('[id=price-roaming]').textContent =
          plan.entitlements.includes('roaming')
            ? 'All-Access Included'
            : `Add All-Access for $${roaming.price / 100}/${roaming.period_unit === 'month' ? 'mo.' : 'yr.'}`;

        // Update Plan class price in CTA Button
        planHTML.querySelector('[id=price-per-class-cta]').textContent =
          isUSRegion
            ? usOverrides.plans[plan.item]?.perClassTextCta
            : `(${isEnthusiast ? 'Less than ' : ''}$${plan.class_price} Per Class)`;

        // Change CTA URL
        const cta = planHTML.querySelector(
          '[id=price-cta]',
        ) as HTMLAnchorElement;
        cta.href = createCtaHref(plan, studio);

        div.appendChild(planEl);
      });

    const style = document.querySelector('style');
    style.sheet.insertRule(
      '#price-cta:hover { background-color: #F69174 !important }',
      style.sheet.cssRules.length,
    );
  };

  // Function to render empty state
  const renderEmptyState = (
    mainContainer: HTMLElement,
    showOffPeakPlans: boolean,
    studio: any,
  ) => {
    // Find empty state container and fill with required empty state text
    const emptyStateContainer = mainContainer.querySelector(
      '[id=pronto-pricing-empty]',
    ) as HTMLElement;
    emptyStateContainer.innerHTML = ''; // Reset container on each render

    const capacityText = document.createElement('p');
    const waitlistText = document.createElement('p');

    if (showOffPeakPlans) {
      capacityText.innerText = fallbackText.capacityText.offPeak;
      waitlistText.innerText = fallbackText.waitlistText.offPeak;
    } else {
      capacityText.innerText = fallbackText.capacityText.none;
      waitlistText.innerText = fallbackText.waitlistText.none;

      // If we are not showing any plans,
      // then find the monthly/annual pricing toggle and hide it
      const toggleContainer = mainContainer.querySelector(
        '[id=pronto-pricing-toggle]',
      ) as HTMLElement;
      toggleContainer.style.display = 'none';
    }

    emptyStateContainer.appendChild(capacityText);
    emptyStateContainer.appendChild(waitlistText);

    if (studio.cms_waitlist_url) {
      const button = document.createElement('a');
      const styles = {
        display: 'flex',
        padding: '16px 32px',
        borderRadius: '0.75rem',
        border: 'none',
        color: 'white',
        backgroundColor: '#f04c23',
        fontWeight: '600',
        fontSize: '1.125rem',
        cursor: 'pointer',
        textDecoration: 'none',
      };

      Object.assign(button.style, styles);
      button.innerText = 'Join Waitlist';
      button.href = studio.cms_waitlist_url;
      button.target = '_blank';

      emptyStateContainer.appendChild(button);
    }

    emptyStateContainer.style.display = 'flex';
    emptyStateContainer.style.flexDirection = 'column';
    emptyStateContainer.style.alignSelf = 'stretch';
    emptyStateContainer.style.alignItems = 'center';
    emptyStateContainer.style.justifyContent = 'center';
  };

  // Function to determine what plans to show
  const getPlansToShow = (studio: any) => {
    // Determine whether to show/hide plans
    let showPeakPlans = true;
    let showOffPeakPlans = false;

    if (studio && studio.capacity_settings) {
      showPeakPlans =
        studio.capacity_settings.is_peak_registration_enabled &&
        (studio.capacity_settings.peak_member_limit === null ||
          studio.peak_plan_members <
            studio.capacity_settings.peak_member_limit);

      showOffPeakPlans =
        studio.capacity_settings.is_off_peak_registration_enabled &&
        (studio.capacity_settings.off_peak_member_limit === null ||
          studio.off_peak_plan_members <
            studio.capacity_settings.off_peak_member_limit);
    }

    return {
      showPeakPlans,
      showOffPeakPlans,
    };
  };

  // Find target element
  const mainContainer = document.getElementById('pronto-pricing-widget-target');
  if (!mainContainer) return;

  // Main function
  const run = async () => {
    let allPlans = await fetch(
      `${baseUrl}/chargebee/plan-list/regions/${regionId}`,
    ).then((res) => res.json());

    const region = await fetch(`${baseUrl}/country/${regionId}`).then((res) =>
      res.json(),
    );

    const allStudios = await fetch(
      `${baseUrl}/studio?includeArchived=true`,
    ).then((res) => res.json());

    // Find Studio
    const studio = allStudios.find(
      (studio: any) =>
        studio?.cms_page_slug?.length > 0 &&
        window.location.pathname.includes(studio.cms_page_slug),
    );

    if (studio) {
      allPlans = studio.plan_set.plan_set_prices
        .map((planSetPrice) => {
          if (
            planSetPrice.price.chargebee.type !== 'plan' &&
            planSetPrice.price.chargebee.type !== 'addon'
          )
            return null;

          return {
            ...planSetPrice.price,
            ...planSetPrice.price.chargebee,
          };
        })
        .filter((p) => !!p);
    }

    const { showPeakPlans, showOffPeakPlans } = getPlansToShow(studio);

    const updatedMainContainer = document.getElementById(
      'pronto-pricing-widget-target',
    );

    // Show/hide annual pricing based on studio
    const cadenceToggle = updatedMainContainer.querySelector(
      '[id=pronto-pricing-toggle]',
    ) as HTMLElement;

    Object.assign(cadenceToggle.style, { display: 'none' });

    if (studio && studio?.show_annual_plans) {
      Object.assign(cadenceToggle.style, { display: 'flex' });
    }

    if (!showPeakPlans) {
      renderEmptyState(updatedMainContainer, showOffPeakPlans, studio);
    }

    const pricingListContainer = updatedMainContainer.querySelector(
      '[id=pronto-pricing-list]',
    ) as HTMLElement;

    pricingListContainer.innerHTML = '';

    const classifiedPlans = categorizePlans(allPlans);
    renderPlanWidgets(
      classifiedPlans,
      pricingListContainer,
      mainContainer.dataset.period,
      region,
      studio,
      {
        showPeakPlans,
        showOffPeakPlans,
      },
    );
  };

  // Run main functions
  getTrackingParams();
  run();

  // Event listener to listen for montlhy or annual plan toggle
  document
    .getElementById('price-period-toggle')
    .addEventListener('change', function () {
      if ((this as HTMLInputElement).checked) {
        mainContainer.dataset.period = 'annual';
      } else {
        mainContainer.dataset.period = 'monthly';
      }
    });

  // The mutation observer watches for changes in the data- attributes of the manualDiv element
  // and re-runs the function when that changes.
  if (mainContainer) {
    const mutationObserver = new MutationObserver(run);
    mutationObserver.observe(mainContainer, { attributes: true });

    mainContainer.addEventListener('change', () => run());
  }
})({
  scriptSrc: document.currentScript?.getAttribute('src'),
  redirectUrl: document.currentScript?.dataset.redirectUrl,
  regionId: document.currentScript?.dataset.regionId,
});
