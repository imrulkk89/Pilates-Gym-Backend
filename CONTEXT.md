# Pronto Pilates Backend Context

This repository contains the backend for Pronto Pilates. Pronto Pilates provides reformer Pilates studios where members subscribe, manage their subscriptions, receive credits, book classes, and access studios through the membership system.

## Language

### Trials

**Trial**:
A subscription state available to a **Referred member** who signs up through a referral. Trials are currently only offered through referral signup.
_Avoid_: Free trial, referral trial, dynamic trial.

**Dynamic referral Trial**:
The `DYNAMIC_REFERRAL_TRIAL` feature-flag variant of the referred-member trial experience. "Dynamic" distinguishes this flow from the previous static trial rule that ended 5 days after signup; the new flow derives the **Trial booking window** from the member's effective subscription start date, then mirrors that window into Chargebee `trial_end` and local credit dates.
_Avoid_: dynamic trial, referral trial.

**Referred member**:
A member who signs up through another member's referral. A referred member may receive a **Trial**.
_Avoid_: Invitee when discussing the member experience.

**Referrer**:
The existing member whose referral led to a **Referred member** signing up.
_Avoid_: Inviter when discussing the member experience.

**Credits**:
The booking allowance a member uses to book classes. Credits may be **Regular credits** or **Non-expiring credits**; trial members use credits the same way other members do.
_Avoid_: Trial credits.

**Regular credits**:
Credits that expire with the member's subscription month. For monthly subscriptions they expire on renewal; for annual subscriptions they reset each month, with the month counted from the subscription start date.
_Avoid_: Monthly credits when the subscription cadence is not the point.

**Non-expiring credits**:
Credits that do not expire. They are otherwise used like **Regular credits** for booking classes.
_Avoid_: Bonus credits unless the source matters.

**Trial booking window**:
The 21-day period in which a **Referred member** must make their first **Eligible anchor booking**. Counted in calendar days in the **Home-studio timezone** from the subscription start. This is distinct from the **Anchored trial window**.
_Avoid_: Booking window, because studio booking settings also use booking-window language.

**Unanchored trial**:
A **Trial** that has a **Trial booking window** but does not yet have an **Eligible anchor booking**. If it never anchors, the trial should not renew into paid membership.
_Avoid_: Active trial, because the 5-day class-use period has not started yet.

**Anchored trial**:
A **Trial** after an **Eligible anchor booking** has fixed the start of the 5-day class-use period.
_Avoid_: Started trial unless the anchor is clear from context.

**Anchored trial window**:
The 5-day period that starts from the **Eligible anchor booking**'s class day. It is different from the initial **Trial booking window**.
_Avoid_: Trial booking window.

**Eligible anchor booking**:
The first qualifying confirmed class booking that turns an **Unanchored trial** into an **Anchored trial**. Waitlist bookings and purchased single-class bookings are not eligible anchor bookings.
_Avoid_: First booking, unless eligibility is already obvious.

**Credit booking**:
A class booking made using **Regular credits** or **Non-expiring credits** rather than a purchased single-class invoice. Credit bookings can be **Eligible anchor bookings**.
_Avoid_: Normal booking.

**Purchased booking**:
A class booking paid for as a standalone purchase because the member has no **Regular credits** or **Non-expiring credits** left. Purchased bookings do not anchor a **Trial**.
_Avoid_: Paid booking, because paid membership has a different meaning.

**Paid member**:
A member whose trial has converted into a renewing paid membership.
_Avoid_: Active member when the distinction from trial status matters.

### Studios And Dates

**Home studio**:
The studio attached to the member's subscription. Trial signup dates are interpreted in the home studio's timezone.
_Avoid_: Signup studio unless referring specifically to the signup form selection.

**Home-studio timezone**:
The local timezone of the member's **Home studio**. Calendar-day trial windows are counted in this timezone.
_Avoid_: User timezone, server timezone.

**Studio-local calendar day**:
The calendar date as observed in the timezone of the studio where the relevant class or event occurs.
_Avoid_: UTC day, server day.

**Pre-launch studio**:
A studio that is accepting signups before it has opened. Referred members signing up for a pre-launch studio become **Future members** until the studio opens.
_Avoid_: Future studio.

**Future member**:
A member whose membership is scheduled to start when a **Pre-launch studio** opens. A future member's **Trial booking window** is based on the studio opening date, not the original signup date.
_Avoid_: Pre-launch member.

**Studio opening date**:
The local calendar date when a **Pre-launch studio** opens and future memberships start. For **Future members**, this date starts the **Trial booking window**.
_Avoid_: Launch timestamp when discussing member-facing behaviour.

### Classes And Bookings

**Class Template**:
A recurring timetable slot for a class at a studio, including its class type, weekday, and local start and end times. A Class Template is not itself bookable until it is materialised as a **Class Instance** for a specific date.
_Avoid_: Class when the distinction from a dated occurrence matters.

**Class Instance**:
The dated occurrence of a **Class Template** on a studio-local calendar day. A member's booking is made against a Class Instance.
_Avoid_: Class Template when referring to a dated bookable occurrence.

**Class Instance materialisation**:
The point where a dated **Class Instance** is created from a **Class Template**, usually when the first member books that class occurrence.
_Avoid_: Booking creation, because a booking is the member's reservation against a Class Instance.

**Active Class Instance**:
A **Class Instance** that has not been cancelled and can accept bookings.
_Avoid_: Non-deleted class instance.

**Cancelled Class Instance**:
A **Class Instance** that an admin has cancelled. If a Class Template has only cancelled Class Instances on a studio-local calendar day, that class is considered cancelled for that day and should not be automatically recreated by member booking. If an **Active Class Instance** also exists for that Class Template and day, the class is still active.
_Avoid_: Deleted class instance.

**Duplicate Class Instance**:
More than one **Class Instance** for the same **Class Template** on the same studio-local calendar day. More than one **Active Class Instance** for that day is an invalid booking-state anomaly.
_Avoid_: Parallel class instance, because that can imply a deliberate extra class.

### Flagged Ambiguities

**Trial**:
Trial can mean either the referral-only subscription state or the 5-day class-use period after anchoring. Use **Trial**, **Unanchored trial**, **Anchored trial**, **Trial booking window**, or **Anchored trial window** for precision.

**Booking window**:
Booking window can mean the trial's initial booking deadline or a studio's general timetable lookahead. Use **Trial booking window** for trials.

**Future**:
Future can describe a member, a subscription, a class, or a studio launch state. Use **Future member** for the member state and **Pre-launch studio** for the studio state.

## Example Dialogue

Product: "A referred member signs up for a pre-launch studio. When does their trial start?"

Engineer: "They enter trial at signup, but it is an unanchored trial. Because they are a future member, the trial booking window starts on the studio opening date in the home-studio timezone."

Product: "If they book a class before the studio opens, does that start the 5-day trial immediately?"

Engineer: "No. A qualifying credit booking can become the eligible anchor booking, but the relevant dates still take effect from the future membership and studio-opening timeline."

Product: "What if they never make an eligible anchor booking?"

Engineer: "The trial remains unanchored and should not renew into paid membership at the end of the trial booking window."
