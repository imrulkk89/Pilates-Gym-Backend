---
name: Streak Feature Architecture
overview: Design and implement a "Weekly Streak" feature that tracks consecutive weeks of class attendance, updates streaks on check-in, runs scheduled jobs for streak loss detection and push notifications (per subscription studio timezone and cohort), and exposes an API for the mobile app including v3 **achievement tiers** (Spark/Habit/Ritual/Lifestyle) per Figma.
todos:
  - id: ppd-2727-data-model-logic-api
    content: 'PPD-2727: Data model, calculation logic & API endpoint. Prisma UserStreak + UserStreakEvent, StreakModule/StreakService/StreakController/DTOs, getStreakData(), handleClassAttended(), processWeeklyStreakCheck(studioId) + getAtRiskUsers(level, studioId) with HomeStudio.timezone per studio and subscription cohort (non-canceled). Register StreakModule in AppModule. Unit tests for StreakService. tsconfig includes test/**/*.'
    status: completed
  - id: ppd-2728-checkin-trigger
    content: 'PPD-2728: Centralised check-in trigger. Inject StreakService into DoorAccessService; call streakService.handleClassAttended() after bookingAttendedResult.isFirstCheckin === true in door-access.service.ts. Add the same call to Kisi webhook path in webhook.service.ts. Import StreakModule in DoorAccessModule and WebhookModule.'
    status: completed
  - id: ppd-2729-active-streak-api
    content: 'PPD-2729: Widget on Activity page and Home page (v3 Figma weekly streak + tier strip). Frontend maps icons to StreakResponseDto.achievement_tier; optional milestone_subtitle or client-built copy from next_tier + weeks_until_next_tier (see plan §3.5).'
    status: pending
  - id: ppd-2730-empty-states-api
    content: "PPD-2730: Empty states (no streak + lost streak). Frontend task -- backend support covered by StreakResponseDto state='empty'|'ended' with message.title/subtitle from PPD-2727."
    status: pending
  - id: ppd-2731-weekly-cron-freeze-loss
    content: 'PPD-2731: Per-studio freeze/loss + first notify. Create StreakCronService with a tick @Cron (e.g. STREAK_CRON_TICK every minute or hourly—see plan §3.3). For each HomeStudio, when local time is Monday 00:05 (1-min window) and not already run that studio-day, call processWeeklyStreakCheck(studioId) and enqueue first-notify BullMQ jobs for that studio only. Idempotency via in-memory flag or persisted studioId+date key. StreakNotificationProcessor for streak-notifications queue. RUN_CRONS guard. BullModule.registerQueue on StreakModule. (StreakService per-studio API lives in PPD-2727.)'
    status: completed
  - id: ppd-2732-freeze-state-ui
    content: "PPD-2732: Freeze state UI. Frontend task -- backend support covered by StreakResponseDto state='at_risk' with is_at_risk flag from PPD-2727."
    status: pending
  - id: ppd-2733-push-notification-cron
    content: "PPD-2733: Per-studio second notify. Same tick pattern as PPD-2731: for each HomeStudio, when local time is Thursday 00:05 (1-min window) and not already run that studio-day, call getAtRiskUsers('second', studioId), send pushes via NotificationsService, set second_notified_at=now() per user. StreakNotificationProcessor unchanged for first-notify jobs (first_notified_at)."
    status: completed
  - id: ppd-2632-did-you-know-streaks
    content: 'PPD-2632: Did You Know: Streaks. Extend ActivityService.getUserActivityMetrics() to read UserStreak via PrismaService (already injected). Add streak_did_you_know: { show: boolean; message: string } | null to the return type. show=true when current_streak >= 2. Messages keyed on streak milestones (2, 5, 10, 20 weeks). Follows existing show_did_you_know pattern in activityTypes.ts.'
    status: pending
  - id: backfill-migration
    content: 'Extra: Write one-time script (scripts/backfill-user-streaks.ts) to backfill UserStreak from Activity. Use each user subscription studio timezone for grace / is_at_risk at run time (same rule as cron §7). Follows pattern of scripts/backfill-signup-booleans.ts.'
    status: pending
  - id: unit-tests-cron
    content: 'Extra: Write unit tests for StreakCronService (per-studio Monday/Thursday windows, idempotency per studio+day, RUN_CRONS guard, notification gating) following booking module test conventions.'
    status: completed
isProject: false
---

# Streak Feature -- Full Architecture and Implementation Plan

## 1. Business Rules Summary

- **Calendar week** = Monday 00:01 to Sunday 23:59 (in studio timezone).
- **Check-in / `last_attended_week`**: Stored as Monday 00:00:00 **UTC**, from `getWeekMonday(now, studioTimezone)` using the **physical check-in studio’s** `timezone` (door / Kisi path). Unchanged from door-access flow.
- **Weekly cron (freeze, loss, notifications)**: Must **not** use one arbitrary studio’s timezone for all users. For each **`HomeStudio`**, compute `currentMonday` / `previousMonday` with **`HomeStudio.timezone`** (fallback `UTC` if null) and run streak evaluation **only for users in that studio’s cohort** (see §3.2 — authoritative studio). This aligns “missed last week” with the same week boundaries as pushes for that cohort.
- **Edge case (v1)**: If a user checks in at a studio whose timezone differs from their **subscription (home) studio**, week boundaries at check-in vs cron may diverge. **v1**: cron and cohort use **subscription `studio_id`** (same notion as [src/common/pipes/user-studio.pipe.ts](src/common/pipes/user-studio.pipe.ts)); check-in continues to use the **check-in studio** timezone. Product may later unify on a single timezone source.
- **Minimum streak** = 1 week with at least one `BOOKING_ATTENDED` activity.
- **Forgiveness**: 1 week grace period. Missing 1 week does not break the streak, but missing 2 consecutive weeks does.
- **Streak update trigger**: First check-in of the week (door access) immediately extends the streak.
- **Push notifications**: Monday cron warns users who missed the previous week. Thursday cron reminds again if still no attendance (3 days from first notification, 3 days before end of week -- close enough to the weekend to incentivise booking).
- **Show streak UI** only when user has >= 3 total `BOOKING_ATTENDED` activities (per PM wiki). Derived via `Activity` COUNT query in `getStreakData()` -- not stored on `UserStreak`.
- **Longest streak** is tracked for the "empty state" / "Ready to start a new run?" UX.
- **Achievement tiers (Pronto Pilates v3 / Figma)**: The widget shows a **four-tier milestone strip** (not a 10-dot bar). Tier is derived from **`current_streak`** only (no extra DB columns). Official week bands:
  - **Spark** — weeks 1–4
  - **Habit** — weeks 5–9
  - **Ritual** — weeks 10–19
  - **Lifestyle** — week 20 and above
    When `current_streak === 0`, treat tier as **none** for the strip (all inactive / empty-state variants per design).
- **Tier icons**: **Client-owned** static assets keyed by tier id (or by `current_streak` using the same bands). The API returns **tier identity and numbers**, not Figma asset URLs, unless product later adds a CMS.
- **Milestone copy (e.g. “3 more weeks to … Habit”)**: Either expose **structured fields** (`next_tier`, `weeks_until_next_tier`) and let the app compose the sentence, or have the backend return an optional **`milestone_subtitle`** (or extend `message`) for copy consistency and future i18n. Bands and thresholds must match the table above in one place (server recommended).

---

## 2. Database Schema Design

### New `UserStreak` Model

A **denormalized, per-user streak record** avoids expensive historical queries on every API call. One row per user, upserted on relevant events.

```prisma
model UserStreak {
  id                     String    @id @default(uuid())
  user_id                String    @unique
  current_streak         Int       @default(0)       // current consecutive weeks
  longest_streak         Int       @default(0)       // all-time best
  streak_start_date      DateTime?                    // Monday of the week the current streak started
  last_attended_week     DateTime?                    // Monday of the most recent week the user attended
  is_at_risk             Boolean   @default(false)    // true when 1 week missed (grace period active)
  first_notified_at      DateTime?                    // cron idempotency guard: null = first push not yet sent this grace cycle
  second_notified_at     DateTime?                    // cron idempotency guard: null = second push not yet sent this grace cycle
  created_at             DateTime  @default(now())
  updated_at             DateTime  @updatedAt

  user                   User      @relation(fields: [user_id], references: [id])

  @@index([is_at_risk])
  @@index([last_attended_week])
}
```

### New `UserStreakEvent` Model (audit log)

A lightweight append-only event log alongside `UserStreak`. Written on every significant state transition. Enables analytics queries (`how often do at-risk users recover?`, `distribution of streak lengths`, `when did a user first hit 4 weeks?`) and allows Segment reports to be reconstructed from the DB.

```prisma
model UserStreakEvent {
  id           String    @id @default(uuid())
  user_id      String
  event_type   UserStreakEventType
  streak_value Int                  // current_streak at the time of the event
  week_date    DateTime             // Monday (UTC) of the week this event relates to
  created_at   DateTime  @default(now())

  user         User      @relation(fields: [user_id], references: [id])

  @@index([user_id])
  @@index([event_type])
}

enum UserStreakEventType {
  STREAK_STARTED
  STREAK_EXTENDED
  STREAK_FROZEN      // grace period entered
  STREAK_RESTORED    // attended during grace period
  STREAK_LOST
}
```

Events are written by `StreakService` on every state change -- never updated or deleted. `UserStreak` remains the fast read-path; `UserStreakEvent` is the historical record.

---

### Cron schedule configuration (env vars)

Cron schedules are configured via environment variables with hardcoded defaults. No DB config table for v1 -- adjust via env vars if needed.

- `STREAK_CRON_TICK` (recommended) -- expression for how often the worker wakes up (e.g. `* * * * *` every minute, or `5 * * * *` hourly). **Monday 00:05** and **Thursday 00:05** are evaluated **per studio in that studio’s local timezone** inside the handler, not as a single server-local “Monday everywhere.”
- Legacy/alternative: reuse `STREAK_CHECK_CRON` as the **tick** schedule only and document that DOW in the expression does **not** replace per-studio local Monday/Thursday checks; avoid assuming `5 0 * * 1` alone is correct for all regions without the per-studio local-time branch.

Add the relation to `User`:

```prisma
model User {
  // ... existing fields
  streak  UserStreak?
}
```

### Why this design is fast

- **Reads**: Single-row lookup by `user_id` (unique index). O(1) for the API endpoint -- no historical aggregation.
- **Writes**: Upsert on check-in and cron. Only 1 row touched per user per event.
- **No per-week rows**: We avoid a growing `StreakWeek` table. The `last_attended_week` + `current_streak` pair is sufficient for streak logic; **v3 UI** derives **achievement tier** and milestone text from `current_streak` (see §1 tier table). A legacy **10-segment** `progress_*` API was an earlier bar concept and is **not** aligned with the four-tier Figma strip — see §3.5.
- **Cron efficiency**: `WHERE is_at_risk = true` or `WHERE last_attended_week < :threshold` uses the index, so each studio batch touches only relevant users. Prefer `UserStreak` joined/filtered via `User` → `Subscription` on `studio_id` (indexed) for cohort scoping.
- **Per-studio tick cost**: Each `STREAK_CRON_TICK` run iterates all studios (cheap at modest studio counts). Optional future: shard or queue per studio if the list grows large.

> **Note on cron approach**: The streak worker is a recurring **system** job, not per-user one-shot. `ScheduledJob` / `ScheduledJobType` remains ill-suited for this. `StreakCronService` uses `@nestjs/schedule` with typically **one tick cron** (`STREAK_CRON_TICK`) that loops **all `HomeStudio` rows** and, for each studio, runs **local Monday 00:05** logic (`processWeeklyStreakCheck(studioId)` + first-notify enqueue) and **local Thursday 00:05** logic (`getAtRiskUsers('second', studioId)` + pushes), with **idempotency per studio + calendar day** so ticks do not double-run. First notifications stay **inline after** that studio’s streak check (BullMQ for delivery), avoiding a separate global first-notify cron racing the check **for that studio**.

---

## 3. Architecture -- Module and Class Design

```mermaid
graph TD
  subgraph StreakModule [StreakModule]
    StreakService["StreakService"]
    StreakCronService["StreakCronService"]
    StreakController["StreakController"]
  end

  subgraph DoorAccessModule [DoorAccessModule]
    ActivityTrackingHelper["ActivityTrackingHelper"]
  end

  subgraph NotificationsModule [NotificationsModule]
    NotificationsService["NotificationsService"]
    PushService["PushService"]
  end

  StreakController -->|"GET /streak"| StreakService
  ActivityTrackingHelper -->|"onFirstCheckin()"| StreakService
  StreakCronService -->|"@Cron tick: per studio Mon or Thu"| StreakService
  StreakCronService --> BullMQ["BullMQ streak-notifications queue"]
  BullMQ -->|"first notify jobs"| NotificationsService
  StreakCronService --> NotificationsService
  StreakService --> PrismaService["PrismaService"]
  NotificationsService --> PushService
```

### 3.1 `StreakModule` (`src/streak/streak.module.ts`)

```
imports: [PrismaModule, NotificationsModule, ConfigModule, BullModule.registerQueue({ name: 'streak-notifications' })]
providers: [StreakService, StreakCronService, StreakNotificationProcessor]
controllers: [StreakController]
exports: [StreakService]
```

`ConfigModule` provides env var access. No `SchedulerRegistry` needed -- `@Cron()` decorators are managed directly by `@nestjs/schedule`.

### 3.2 `StreakService` (`src/streak/streak.service.ts`)

Core business logic. Stateless, injected with `PrismaService`.

**Key methods:**

- `getStreakData(userId: string): Promise<StreakResponseDto>` -- Reads `UserStreak` (single row) and runs one additional `prisma.activity.count({ where: { user_id, type: 'BOOKING_ATTENDED' } })` to populate `show_streak`. Also derives **v3 tier fields** (`achievement_tier`, `next_tier`, `weeks_until_next_tier`, optional `milestone_subtitle`) from `current_streak` per §1 / §3.5 — no extra DB reads.
- `handleClassAttended(userId: string, studioTimezone: string): Promise<UserStreak>` -- Called from `ActivityTrackingHelper` on first check-in. Determines the current calendar week (Monday), compares with `last_attended_week`, and upserts the streak. This is where immediate streak extension happens (Streak01 acceptance test).
- `processWeeklyStreakCheck(studioId: string): Promise<UserStreak[]>` -- Called when **this studio’s** local Monday hits the check window. Loads `HomeStudio` (timezone), computes `currentMonday` / `previousMonday` in **that** timezone, `findMany` on `UserStreak` **scoped to users whose authoritative studio is `studioId`** (see below). Same `weeksAbsent` / freeze / loss / `UserStreakEvent` logic as before, but **per studio**. Returns newly at-risk users **in that cohort** for first-notify enqueue.
- `getAtRiskUsers(notificationLevel: 'first' | 'second', studioId: string): Promise<UserStreak[]>` -- Same predicates as before **plus** the same user cohort filter: `is_at_risk` + notification flags, restricted to users on subscription for `studioId`, so Monday/Thursday work does not cross studios.

**Authoritative studio for cron and notifications**

- **Cohort**: Users with an **active `Subscription`** for `subscription.studio_id === studioId` (aligned with [src/common/pipes/user-studio.pipe.ts](src/common/pipes/user-studio.pipe.ts): subscription defines the member’s home studio). Users **without** a subscription: **v1** exclude from cron batch updates or document explicitly as out of scope (product call).
- **Timezone for `currentMonday` / `previousMonday`**: `HomeStudio.timezone` for that `studioId` (fallback `UTC` if null).

**Streak extension logic in `handleClassAttended`:**

```
currentWeekMonday = getMonday(now, studioTimezone)

if (last_attended_week === currentWeekMonday)
  -> already attended this week, no-op (Streak02 test)

if (gap === 1 week  OR  (gap === 2 weeks AND is_at_risk === true))
  -> extend: current_streak++
  -> CLEAR at-risk state: is_at_risk = false, first_notified_at = null, second_notified_at = null

if (last_attended_week is null  OR  gap > 2 weeks  OR  (gap === 2 weeks AND is_at_risk === false))
  -> new streak: current_streak = 1, streak_start_date = currentWeekMonday
  -> CLEAR at-risk state: is_at_risk = false, first_notified_at = null, second_notified_at = null

update longest_streak = max(current_streak, longest_streak)
update last_attended_week = currentWeekMonday

// Write UserStreakEvent:
if extending -> INSERT { event_type: STREAK_EXTENDED (or STREAK_RESTORED if is_at_risk was true), streak_value: new current_streak, week_date: currentWeekMonday }
if new streak -> INSERT { event_type: STREAK_STARTED, streak_value: 1, week_date: currentWeekMonday }
```

> **Why `is_at_risk` replaces `missed_weeks` here**: `missed_weeks` was removed from the schema as it is fully derivable and created a drift risk. `is_at_risk` is the stored indicator for grace-period status and is set by the weekly cron. A gap of 2 weeks while `is_at_risk = true` means the user is in their grace window and attending now extends the streak. A gap of 2 weeks while `is_at_risk = false` means the cron has not yet run (edge case) or the streak was already reset -- treat as new streak to be safe.

**Key safety**: When `handleClassAttended` runs, it always clears `is_at_risk`, `first_notified_at`, and `second_notified_at`. This guarantees that if a user receives the first notification (e.g. Monday) and then attends a class before the second notification fires (e.g. Thursday), the second cron will skip them because `is_at_risk` is `false`.

### 3.3 `StreakCronService` (`src/streak/streak-cron.service.ts`)

Uses NestJS `@Cron()` from `@nestjs/schedule`. Guarded by `RUN_CRONS` (same pattern as `SchedulerService`).

**Recommended v1 pattern — one tick, per-studio local Monday / Thursday**

1. `@Cron(process.env.STREAK_CRON_TICK ?? '* * * * *')` (or a less frequent tick, e.g. `5 * * * *`).
2. If `!isEnabled()`, return.
3. Load all `HomeStudio` rows (`id`, `timezone`).
4. For **each** studio, derive **local** date/time in `HomeStudio.timezone` (fallback `UTC`).
5. **Monday branch**: If local time is **Monday 00:05** (treat a **1-minute window** to tolerate tick drift) **and** this studio has **not** already run the Monday check for this **local calendar day** (in-memory map, or persisted key e.g. `streak_monday_run:{studioId}:{localDate}` in DB/Redis), then:
   - `atRiskUsers = await streakService.processWeeklyStreakCheck(studioId)`
   - `notifyQueue.addBulk(...)` for each `user_id` in `atRiskUsers`
   - Record idempotency for that studio + local Monday date.
6. **Thursday branch**: Same idea for **Thursday 00:05** — if window matches and not already run for that studio + local Thursday date:
   - `users = await streakService.getAtRiskUsers('second', studioId)`
   - Send pushes via `NotificationsService`, set `second_notified_at = now()` per user (batched).

Alternative at larger scale: repeatable BullMQ jobs **per `studioId`** with offsets derived from timezone (more moving parts; tick + local check is enough for modest studio counts).

```typescript
@Injectable()
export class StreakCronService {
  constructor(
    private readonly streakService: StreakService,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @InjectQueue('streak-notifications') private readonly notifyQueue: Queue,
  ) {}

  @Cron(process.env.STREAK_CRON_TICK ?? '* * * * *')
  async handleStreakTick() {
    if (!this.isEnabled()) return;
    const studios = await this.prisma.homeStudio.findMany({
      select: { id: true, timezone: true },
    });
    for (const studio of studios) {
      // if local Mon 00:05 in studio.timezone && !alreadyRanMonday(studio.id)
      const atRisk = await this.streakService.processWeeklyStreakCheck(
        studio.id,
      );
      await this.notifyQueue.addBulk(
        atRisk.map((u) => ({
          name: 'first-notify',
          data: { userId: u.user_id },
        })),
      );
      // if local Thu 00:05 && !alreadyRanThursday(studio.id)
      const secondRound = await this.streakService.getAtRiskUsers(
        'second',
        studio.id,
      );
      // send pushes + update second_notified_at
    }
  }

  private isEnabled(): boolean {
    return this.configService.get('RUN_CRONS')?.toLowerCase() === 'true';
  }
}
```

(Pseudocode elides idempotency guards and empty-array skips — real code must short-circuit when the local window does not match.)

A `StreakNotificationProcessor` (`@Processor('streak-notifications')`) handles `first-notify` jobs: sends the push via `NotificationsService` and sets `first_notified_at = now()`. BullMQ provides automatic retries if the push service is temporarily unavailable.

**Streak check (per studio, local Monday 00:05 window):**

1. For this `studioId`, compute `currentMonday` / `previousMonday` using **this** `HomeStudio.timezone`.
2. Find `UserStreak` rows **for users in this studio’s subscription cohort** where `last_attended_week < previousMonday` and `current_streak > 0`.
3. For each row, compute `weeksAbsent` from `currentMonday` vs `last_attended_week` (same formula as today).
4. If `weeksAbsent === 1` -> `STREAK_FROZEN`, at-risk flags, collect for first notify.
5. If `weeksAbsent >= 2` -> `STREAK_LOST`, reset streak fields.
6. Return at-risk list; enqueue first-notify jobs for that list.

**First notify BullMQ processor (`StreakNotificationProcessor`):**

1. Receives `{ userId }` job data.
2. Sends push: "Don't lose your streak! Book a class to keep your run going."
3. Sets `first_notified_at = now()` on the user's `UserStreak` row.
4. BullMQ retries automatically on push service failure.

**Second notification (per studio, local Thursday 00:05 window):**

1. `getAtRiskUsers('second', studioId)` → `is_at_risk = true AND first_notified_at IS NOT NULL AND second_notified_at IS NULL` **and** user in cohort.
2. Send push: "Your streak is about to end! Book now to keep going."
3. Set `second_notified_at = now()`.

**Why `first_notified_at` and `second_notified_at` live on `UserStreak`:**
These are cron idempotency guards, not streak data. They answer "has this push already been sent during the current grace cycle?" so the Thursday cron and BullMQ processor never double-send. They are cleared at the start of each grace cycle (Monday cron, step 3) and when the user attends (`handleClassAttended` clears both). A separate `UserStreakNotification` table would add a join to every cron query for no analytical benefit -- the existing `Notification` table (written by `NotificationsService`) already serves as the audit log for push delivery. These two fields are purely operational.

**Why `is_at_risk` check is sufficient to skip users who attended after first notification:**
When a user checks in, `handleClassAttended()` sets `is_at_risk = false` and clears both `first_notified_at` and `second_notified_at`. So the second cron's query `WHERE is_at_risk = true` naturally excludes them.

**Batch processing for performance:**

- Use `prisma.$queryRaw` or `updateMany` for bulk status updates rather than per-user loops.
- Process notifications in batches of ~100 users.

### 3.4 `StreakController` (`src/streak/streak.controller.ts`)

```typescript
@Controller('streak')
export class StreakController {
  @UseGuards(AccessTokenGuard)
  @Get()
  getStreak(@UserStudio(UserStudioPipe) userWithStudio: UserWithStudio) {
    return this.streakService.getStreakData(userWithStudio.userId);
  }
}
```

### 3.5 API Response DTO (`src/streak/dto/streak-response.dto.ts`)

**Target shape (v3 / Figma — Pronto Pilates v3 weekly streak widget)** aligns tier strip + dynamic milestone line with §1.

```typescript
type StreakAchievementTier =
  | 'none'
  | 'spark'
  | 'habit'
  | 'ritual'
  | 'lifestyle';

interface StreakResponseDto {
  current_streak: number; // 0 if no active streak
  longest_streak: number; // all-time best
  streak_start_date: string | null;
  is_at_risk: boolean; // true = 1 missed week, grace active
  show_streak: boolean; // true when Activity COUNT(BOOKING_ATTENDED) >= 3
  /** Tier for current run; maps to Spark/Habit/Ritual/Lifestyle row highlight in Figma. */
  achievement_tier: StreakAchievementTier;
  /** Next tier when not at Lifestyle; null at max tier. */
  next_tier: StreakAchievementTier | null;
  /** Weeks needed to reach next_tier lower bound; null at max tier. */
  weeks_until_next_tier: number | null;
  /**
   * Optional server-composed line, e.g. "3 more weeks to build Pilates into a life-changing Habit."
   * Omit if the client builds copy from next_tier + weeks_until_next_tier only.
   */
  milestone_subtitle?: string | null;
  /**
   * Legacy: 10-segment bar (pre-v3). Deprecate or remove once all clients use achievement_tier + tiers.
   * If still present during migration, document as unrelated to the four-tier strip.
   */
  progress_segments?: number;
  progress_total?: number;
  state: 'empty' | 'active' | 'at_risk' | 'ended';
  message: {
    title: string;
    subtitle: string;
  };
}
```

**Implementation note**: `achievement_tier`, `next_tier`, and `weeks_until_next_tier` are **computed in `getStreakData()`** from `current_streak` using the §1 bands (single source of truth in code). No Prisma migration required for tiers.

The `state` and `message` fields allow the frontend to pick the correct Figma variant:

- `empty`: `current_streak === 0 AND longest_streak === 0` -- "No streak yet" / "Attend a class to start your first streak."
- `active`: `current_streak === 1` -- "You've started a streak!" / "One class this week keeps it going."; `current_streak >= 2` -- "You're on a X-week streak" / "Great consistency." (v3 header may still use similar title; **milestone strip** uses `achievement_tier` + optional `milestone_subtitle`.)
- `at_risk`: `is_at_risk === true` -- "Don't lose your streak!" / "Book a class to keep your run going."
- `ended`: `current_streak === 0 AND longest_streak > 0` -- "Ready to start a new run?" / "Your longest streak was 1 week." (singular) or "… was X weeks." Clients may hide the streak widget unless `longest_streak >= 2` (or similar); the API can still return `ended` with `longest_streak === 1` for other surfaces.

**Figma reference** (v3 weekly streak + achievement row): file `0NWsLWHVvFSwlGO7DRezVL`, node `10158:42755` (and related variants in the same file).

---

## 4. Integration with Door Access (Check-in)

The streak update hooks into [src/door-access/door-access.service.ts](src/door-access/door-access.service.ts), **not** inside `ActivityTrackingHelper`. `DoorAccessService` already calls `activityTrackingHelper.recordBookingAttendedActivity()` and receives `bookingAttendedResult.isFirstCheckin`. The streak call is added immediately after, using that existing return value:

```typescript
const bookingAttendedResult =
  await activityTrackingHelper.recordBookingAttendedActivity(user, studio, {
    doorId,
    coordinates,
    bookingsToday,
  });

// Existing unlock + activity tracking...

if (bookingAttendedResult.isFirstCheckin) {
  await this.streakService.handleClassAttended(user.id, studio.timezone);
}
```

`ActivityTrackingHelper` requires **no changes** -- its constructor and internals stay the same. `StreakService` is injected directly into `DoorAccessService` (which is DI-managed); no need to thread it through the helper.

For the **Kisi webhook** path in [src/webhook/webhook.service.ts](src/webhook/webhook.service.ts), add the same `streakService.handleClassAttended()` call after the `BOOKING_ATTENDED` update.

---

## 5. Data Flow Diagrams

### Check-in Streak Update Flow

```mermaid
sequenceDiagram
  participant App as Mobile App
  participant Door as DoorAccessService
  participant Helper as ActivityTrackingHelper
  participant Streak as StreakService
  participant DB as PostgreSQL

  App->>Door: POST /door-access/unlock
  Door->>Helper: recordBookingAttendedActivity()
  Helper->>DB: $transaction(update Activity)
  Helper-->>Door: isFirstCheckin=true
  Door->>Streak: handleClassAttended(userId, tz)
  Streak->>DB: SELECT UserStreak WHERE user_id
  Streak->>Streak: Calculate week, compare
  Streak->>DB: UPSERT UserStreak
  Streak-->>Door: updated streak
  Door-->>App: 200 OK (check-in success)
```

### Cron Notification Flow (generalized)

```mermaid
sequenceDiagram
  participant Cron as StreakCronService
  participant Streak as StreakService
  participant DB as PostgreSQL
  participant Notif as NotificationsService
  participant Push as PushService

  Note over Cron: Tick runs; for each studio where local Mon 00:05 matches
  Cron->>Streak: processWeeklyStreakCheck(studioId)
  Streak->>DB: Batch update cohort users is_at_risk, reset lost streaks
  Streak-->>Cron: atRiskUsers[]
  Cron->>Cron: addBulk first-notify jobs

  Note over Cron: First notify via BullMQ processor
  loop each job
    Notif->>Push: sendToUser via Expo
    Notif->>DB: SET first_notified_at=now()
  end

  Note over Cron: Same tick or later; for each studio where local Thu 00:05 matches
  Cron->>Streak: getAtRiskUsers('second', studioId)
  Streak->>DB: SELECT cohort AND is_at_risk AND first_notified AND NOT second_notified
  Note over DB: Attendees excluded; handleClassAttended cleared is_at_risk
  Streak-->>Cron: users[]
  loop each batch
    Cron->>Notif: create(push notification)
    Notif->>DB: INSERT Notification
    Notif->>Push: sendToUser via Expo
    Cron->>DB: UPDATE SET second_notified_at=now()
  end
```

---

## 6. Performance Optimizations

- **Single-row read for API**: `UserStreak` is indexed by `user_id` (unique). The `GET /streak` endpoint does one indexed lookup -- no joins, no aggregation.
- **Batch cron updates**: Use two bulk queries -- `UPDATE ... WHERE last_attended_week = twoWeeksAgoMonday AND is_at_risk = false` to mark first-time grace users, and `UPDATE ... WHERE last_attended_week <= twoWeeksAgoMonday AND is_at_risk = true` to reset lost streaks. `weeksAbsent` is computed from `last_attended_week` in the query predicate rather than stored. No N+1 loops.
- **Incremental write on check-in**: `handleClassAttended` is a single upsert. It runs inside the existing door-access request, adding ~2-5ms.
- **Notification batching**: Process push notifications in chunks of 100 using Expo's batch API (already supported by `PushService.send()`).
- **Minimal Activity reads**: The only `Activity` query at read-time is a single `COUNT` for `show_streak` (indexed on `user_id` + `type`). All streak state (`current_streak`, `is_at_risk`, etc.) comes from the single `UserStreak` row -- no week-by-week aggregation.
- **Index on `is_at_risk`**: The cron's `WHERE is_at_risk = true` query hits a partial index, scanning only affected users.
- **Index on `last_attended_week`**: Used when selecting cohort users who may have missed last week (per-studio `previousMonday`).

---

## 7. Migration Strategy for Existing Users

A one-time backfill script scans `Activity` records to build `UserStreak` and `UserStreakEvent` rows for all existing users. It must compute **all** fields, not just streak counts -- otherwise users whose `last_attended_week` is 7-14 days ago at script run time would start with `is_at_risk = false` and require two cron cycles before being correctly handled.

Steps:

1. Query all users who have at least one `BOOKING_ATTENDED` activity.
2. For each user, order attended weeks chronologically and compute:

- `current_streak` and `longest_streak` from consecutive week sequences
- `last_attended_week` (most recent attended Monday in UTC)
- `streak_start_date` (Monday of the week the current streak started)
- `is_at_risk`: set to `true` if `last_attended_week` is exactly 1 week before **that user's subscription studio** run-time Monday (same timezone rule as cron — use `subscription.studio` → `HomeStudio.timezone` for “current Monday” at backfill time); `false` otherwise

3. Bulk insert `UserStreak` rows.
4. For each user, also insert a `UserStreakEvent` row for each significant transition reconstructed from their attendance history (`STREAK_STARTED`, `STREAK_EXTENDED`, `STREAK_LOST` events).

This is implemented as a standalone script in [scripts/](scripts/), following the same pattern as existing backfill scripts (e.g. `scripts/backfill-signup-booleans.ts`, `scripts/backfill-terms-and-conditions.ts`).

---

## 8. Did You Know: Streaks (PPD-2632)

The Activity page already calls `ActivityService.getUserActivityMetrics()` to load all "Did You Know" content (gated by `show_did_you_know: boolean` at `total_attended_classes >= 10`). Streak "Did You Know" facts belong in the same response, not in `StreakResponseDto`.

**Implementation**: Extend `getUserActivityMetrics()` in [src/activity/activity.service.ts](src/activity/activity.service.ts):

1. Inject `StreakService` into `ActivityService` (or query `UserStreak` directly via `PrismaService`, which is already injected).
2. Read `current_streak` and `longest_streak` from the user's `UserStreak` row alongside the existing metrics query.
3. Add streak-specific fields to the return type:

```typescript
streak_did_you_know: {
  show: boolean;    // true when streak qualifies (e.g. current_streak >= 2)
  message: string;  // selected from curated list based on streak milestone
} | null;
```

Example messages based on streak milestones (2, 5, 10, 20 weeks):

- "You've been consistent for X weeks -- that's in the top Y% of members!"
- "Members who maintain a 4+ week streak are 3x more likely to hit their fitness goals."
- "Your longest streak was X weeks. Can you beat it?"

No additional DB queries needed beyond the `UserStreak` row read (single indexed lookup by `user_id`).

---

## 9. Files to Create/Modify

### New Files

- `src/streak/streak.module.ts` -- Module definition
- `src/streak/streak.service.ts` -- Core streak logic
- `src/streak/streak-cron.service.ts` -- Tick cron + per-studio local Monday/Thursday windows
- `src/streak/streak.controller.ts` -- REST endpoint
- `src/streak/dto/streak-response.dto.ts` -- Response shape; extend with §3.5 v3 fields (`achievement_tier`, `next_tier`, `weeks_until_next_tier`, optional `milestone_subtitle`); deprecate/remove legacy `progress_*` when clients migrate
- `src/streak/streak-notification.processor.ts` -- BullMQ processor for `streak-notifications` queue (handles `first-notify` jobs)
- `src/streak/streak.service.spec.ts` -- Unit tests
- `src/streak/streak-cron.service.spec.ts` -- Cron unit tests
- `prisma/migrations/XXXXXX_add_user_streak/migration.sql` -- Generated by Prisma
- `scripts/backfill-user-streaks.ts` -- One-time backfill script for existing users

### Modified Files

- [prisma/schema.prisma](prisma/schema.prisma) -- Add `UserStreak` + `UserStreakEvent` models and `UserStreakEventType` enum, update `User` relation
- [src/app.module.ts](src/app.module.ts) -- Import `StreakModule`
- [src/door-access/door-access.module.ts](src/door-access/door-access.module.ts) -- Import `StreakModule`
- [src/door-access/door-access.service.ts](src/door-access/door-access.service.ts) -- Inject `StreakService`, call `handleClassAttended()` after `bookingAttendedResult.isFirstCheckin === true`
- [src/webhook/webhook.service.ts](src/webhook/webhook.service.ts) -- Inject `StreakService`, call `handleClassAttended()` in Kisi path
- [src/webhook/webhook.module.ts](src/webhook/webhook.module.ts) -- Import `StreakModule`
- [src/activity/activity.service.ts](src/activity/activity.service.ts) -- Add `streak_did_you_know` to `getUserActivityMetrics()` return by reading `UserStreak` via `PrismaService`
- [src/streak/streak.service.ts](src/streak/streak.service.ts) -- `processWeeklyStreakCheck(studioId)`, `getAtRiskUsers(level, studioId)`, subscription cohort + per-studio `HomeStudio.timezone` (PPD-2727); `getStreakData()` tier + milestone computation per §3.5 (v3 implementation ticket)

---

## Revision note (multi-timezone)

Per-studio evaluation replaces the earlier “single reference timezone for all users” approach, which was incorrect when `HomeStudio` rows use different IANA timezones (e.g. AU vs US). Cron and notifications must use **each studio’s** `timezone` and **subscription cohort** so week boundaries match the product definition in §1.

## Revision note (v3 Figma — achievement tiers)

Pronto Pilates v3 replaces the **10-segment progress bar** concept with a **four-tier** strip (Spark / Habit / Ritual / Lifestyle) and optional **milestone** subtitle. §1 and §3.5 are the contract; implementation in [src/streak/streak.service.ts](src/streak/streak.service.ts) + [src/streak/dto/streak-response.dto.ts](src/streak/dto/streak-response.dto.ts) may lag until a follow-up ticket wires `achievement_tier`, `next_tier`, `weeks_until_next_tier`, and optional `milestone_subtitle` into `getStreakData()`.
