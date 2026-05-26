# Subscription Renewal Timestamp Conventions

Subscription renewal moments — Chargebee `trial_end` / `next_billing_at`, plus any local mirrors such as `TrialState.original_trial_end_at` and `TrialState.current_trial_end_at` — are stored as 01:00 in the subscription's home-studio timezone on the renewal day, normalised via `getAdjustedNbd` (`src/helpers/date-converters.ts`). The paired `Subscription.credit_end_date` is stored as end-of-day local on the _previous_ day (the last day credits are valid). The 1-hour offset keeps the renewal anchored to the intended local calendar day across DST transitions; pairing it with end-of-day-local credit expiry lets the UI present credit validity as "through the last booking day" without straddling the renewal moment.

## Considered Options

- **00:00 local on the renewal day.** Rejected: a spring-forward DST transition shifts the wall clock so the renewal can land on the wrong local calendar day.
- **Midnight UTC.** Rejected: renews on the wrong local calendar day for any studio outside UTC, which is every studio we operate.
- **Mirror `credit_end_date` to the renewal instant.** Rejected: members would see credit validity straddling the renewal moment, which reads as "credits valid into the next billing period" — the opposite of the intended UI semantics.
