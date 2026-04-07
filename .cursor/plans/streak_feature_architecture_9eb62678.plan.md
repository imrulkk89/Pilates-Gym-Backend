---
name: Streak Feature Architecture
overview: Design and implement a "Weekly Streak" feature that tracks consecutive weeks of class attendance, updates streaks on check-in, runs weekly cron jobs for streak loss detection and push notifications, and exposes an API for the mobile app.
todos:
  - id: ppd-2727-data-model-logic-api
<<<<<<< HEAD
    content: 'PPD-2727: Data model, calculation logic & API endpoint. Create Prisma schema (UserStreak model only), run migration, create StreakModule/StreakService/StreakController/DTOs, implement getStreakData(), handleClassAttended(), processWeeklyStreakCheck(), getAtRiskUsers(). Register StreakModule in AppModule.'
    status: in_progress
=======
    content: 'PPD-2727: Data model, calculation logic & API endpoint. Create Prisma schema (UserStreak model), run migration, create StreakModule/StreakService/StreakController/DTOs, implement getStreakData(), handleClassAttended(), processWeeklyStreakCheck(), getAtRiskUsers(). Register StreakModule in AppModule. Unit tests for StreakService written (21 passing). tsconfig.json updated to include test/**/*.'
    status: completed
>>>>>>> PPD-2724/streaks-architecture
  - id: ppd-2728-checkin-trigger
    content: 'PPD-2728: Centralised check-in trigger. Inject StreakService into DoorAccessService; call streakService.handleClassAttended() after bookingAttendedResult.isFirstCheckin === true in door-access.service.ts. Add the same call to Kisi webhook path in webhook.service.ts. Import StreakModule in DoorAccessModule and WebhookModule.'
    status: pending
  - id: ppd-2729-active-streak-api
    content: "PPD-2729: Widget on Activity page and Home page (active streak state). Frontend task -- backend support already covered by StreakResponseDto state='active' from PPD-2727."
    status: pending
  - id: ppd-2730-empty-states-api
    content: "PPD-2730: Empty states (no streak + lost streak). Frontend task -- backend support covered by StreakResponseDto state='empty'|'ended' with message.title/subtitle from PPD-2727."
    status: pending
  - id: ppd-2731-weekly-cron-freeze-loss
    content: 'PPD-2731: Weekly cron for freeze and loss logic. Create StreakCronService with @Cron() decorators (STREAK_CHECK_CRON env var, default Monday 00:05). Monday cron calls processWeeklyStreakCheck() and enqueues first-notify BullMQ jobs. Create StreakNotificationProcessor for BullMQ streak-notifications queue. Guard by RUN_CRONS env var (same pattern as SchedulerService). Add BullModule.registerQueue to StreakModule.'
    status: pending
  - id: ppd-2732-freeze-state-ui
    content: "PPD-2732: Freeze state UI. Frontend task -- backend support covered by StreakResponseDto state='at_risk' with is_at_risk flag from PPD-2727."
    status: pending
  - id: ppd-2733-push-notification-cron
    content: "PPD-2733: Push notification cron for freeze nudge. Implement Thursday second-notify cron in StreakCronService (STREAK_SECOND_NOTIFY_CRON env var, default Thursday 00:05). Calls getAtRiskUsers('second'), sends push via NotificationsService, sets second_notified_at=now(). StreakNotificationProcessor handles first-notify jobs: sends push, sets first_notified_at=now()."
    status: pending
  - id: ppd-2632-did-you-know-streaks
    content: 'PPD-2632: Did You Know: Streaks. Extend ActivityService.getUserActivityMetrics() to read UserStreak via PrismaService (already injected). Add streak_did_you_know: { show: boolean; message: string } | null to the return type. show=true when current_streak >= 2. Messages keyed on streak milestones (2, 5, 10, 20 weeks). Follows existing show_did_you_know pattern in activityTypes.ts.'
    status: pending
  - id: backfill-migration
    content: 'Extra: Write one-time migration/seed script (scripts/backfill-user-streaks.ts) to backfill UserStreak for existing users from Activity history. Scan BOOKING_ATTENDED records, compute current_streak, longest_streak, last_attended_week, streak_start_date, and is_at_risk for users whose last_attended_week falls in the grace window at run time. Follows pattern of scripts/backfill-signup-booleans.ts.'
    status: pending
  - id: unit-tests-cron
    content: 'Extra: Write unit tests for StreakCronService (batch processing, notification gating, RUN_CRONS guard) following booking module test conventions.'
    status: pending
isProject: false
---

# Streak Feature -- Full Architecture and Implementation Plan

## 1. Business Rules Summary

- **Calendar week** = Monday 00:01 to Sunday 23:59 (in studio timezone).
- **Week storage timezone**: `last_attended_week` is stored as Monday 00:00:00 **UTC** (the result of converting the studio-local Monday to UTC via `getMonday(now, studioTimezone)`). The cron also computes `previousMonday` in UTC using the same helper with a single reference timezone. This guarantees consistent date comparisons regardless of the user's studio timezone -- no per-user timezone grouping is needed in the cron.
- **Minimum streak** = 1 week with at least one `BOOKING_ATTENDED` activity.
- **Forgiveness**: 1 week grace period. Missing 1 week does not break the streak, but missing 2 consecutive weeks does.
- **Streak update trigger**: First check-in of the week (door access) immediately extends the streak.
- **Push notifications**: Monday cron warns users who missed the previous week. Thursday cron reminds again if still no attendance (3 days from first notification, 3 days before end of week -- close enough to the weekend to incentivise booking).
- **Show streak UI** only when user has >= 3 total `BOOKING_ATTENDED` activities (per PM wiki). Derived via `Activity` COUNT query in `getStreakData()` -- not stored on `UserStreak`.
- **Longest streak** is tracked for the "empty state" / "Ready to start a new run?" UX.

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

- `STREAK_CHECK_CRON` (default: `5 0 * * 1`)
- `STREAK_SECOND_NOTIFY_CRON` (default: `5 0 * * 4`)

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
- **No per-week rows**: We avoid a growing `StreakWeek` table. The `last_attended_week` + `current_streak` pair is sufficient to reconstruct the progress bar (current streak position out of a 10-segment bar).
- **Cron efficiency**: `WHERE is_at_risk = true` or `WHERE last_attended_week < :threshold` uses the index, so the cron touches only relevant users.

> **Note on cron approach**: The streak cron is a recurring system-wide job, not a per-user one-shot. The existing `ScheduledJob` / `ScheduledJobType` pattern is datetime-based and per-entity (tied to a specific booking or subscription row) -- it is not suited for recurring batch jobs. Instead, `StreakCronService` uses NestJS's built-in `@Cron()` decorator from `@nestjs/schedule`, which is already loaded in `AppModule`. This is the idiomatic NestJS approach and adds no second cron infrastructure. There are **two crons**: Monday streak check (which enqueues first notifications via BullMQ inline) and Thursday second notification. A separate Monday notification cron was removed to avoid a race condition where the notification cron could fire before the streak check finished processing all users.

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
  StreakCronService -->|"@Cron: streak check"| StreakService
  StreakCronService -->|"@Cron: second notify"| StreakService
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

- `getStreakData(userId: string): Promise<StreakResponseDto>` -- Reads `UserStreak` (single row) and runs one additional `prisma.activity.count({ where: { user_id, type: 'BOOKING_ATTENDED' } })` to populate `show_streak`. Both are fast indexed lookups; no historical aggregation beyond this count.
- `handleClassAttended(userId: string, studioTimezone: string): Promise<UserStreak>` -- Called from `ActivityTrackingHelper` on first check-in. Determines the current calendar week (Monday), compares with `last_attended_week`, and upserts the streak. This is where immediate streak extension happens (Streak01 acceptance test).
- `processWeeklyStreakCheck(): Promise<UserStreak[]>` -- Called by cron. Finds all users whose `last_attended_week` is older than the previous Monday, computes `weeksAbsent = floor((currentMonday - last_attended_week) / 7) - 1`, resets streaks where `weeksAbsent >= 2`, marks users as `is_at_risk` when `weeksAbsent === 1`, and **returns the list of newly at-risk users** so the cron can enqueue first-notify jobs immediately.
- `getAtRiskUsers(notificationLevel: 'first' | 'second'): Promise<UserStreak[]>` -- Returns users who are at risk and have not yet been notified at the given level. For `'first'`: `WHERE is_at_risk = true AND first_notified_at IS NULL`. For `'second'`: `WHERE is_at_risk = true AND first_notified_at IS NOT NULL AND second_notified_at IS NULL`.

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

Uses NestJS's built-in `**@Cron()` decorators from `@nestjs/schedule`. No `SchedulerRegistry`, no `onModuleInit`, no manual `CronJob` wiring. Cron expressions are read from `process.env` at decoration time (populated before bootstrap) with hardcoded defaults. Guarded by `RUN_CRONS` env var via a check at the top of each handler (same pattern as `SchedulerService`).

Two crons only:

- **Monday `STREAK_CHECK_CRON`**: marks at-risk users and enqueues first-notify jobs into BullMQ inline. No race condition -- notifications are guaranteed to be queued for exactly the users the check processes.
- **Thursday `STREAK_SECOND_NOTIFY_CRON`**: queries the (much smaller) set of still-at-risk users and sends the second push directly via `NotificationsService`.

```typescript
@Injectable()
export class StreakCronService {
  constructor(
    private readonly streakService: StreakService,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
    @InjectQueue('streak-notifications') private readonly notifyQueue: Queue,
  ) {}

  @Cron(process.env.STREAK_CHECK_CRON ?? '5 0 * * 1')
  async handleStreakCheck() {
    if (!this.isEnabled()) return;
    const atRiskUsers = await this.streakService.processWeeklyStreakCheck();
    // enqueue first notification for each newly at-risk user
    await this.notifyQueue.addBulk(
      atRiskUsers.map((u) => ({
        name: 'first-notify',
        data: { userId: u.user_id },
      })),
    );
  }

  @Cron(process.env.STREAK_SECOND_NOTIFY_CRON ?? '5 0 * * 4')
  async handleSecondNotification() {
    if (!this.isEnabled()) return;
    // fetch at-risk users with first_notified_at IS NOT NULL AND second_notified_at IS NULL
    // send push via NotificationsService, set second_notified_at = now()
  }

  private isEnabled(): boolean {
    return this.configService.get('RUN_CRONS')?.toLowerCase() === 'true';
  }
}
```

A `StreakNotificationProcessor` (`@Processor('streak-notifications')`) handles `first-notify` jobs: sends the push via `NotificationsService` and sets `first_notified_at = now()`. BullMQ provides automatic retries if the push service is temporarily unavailable.

**Streak check handler (`STREAK_CHECK_CRON` -- e.g. Monday 00:05):**

1. Find all `UserStreak` rows where `last_attended_week < previousMonday` (user did NOT attend last week).
2. Compute `weeksAbsent = floor((currentMonday - last_attended_week) / 7) - 1` for each row.
3. If `weeksAbsent === 1` -> set `is_at_risk = true`, clear `first_notified_at` and `second_notified_at`. Collect into `atRiskUsers`. Write `UserStreakEvent { event_type: STREAK_FROZEN, streak_value: current_streak, week_date: previousMonday }`.
4. If `weeksAbsent >= 2` -> streak is lost: set `current_streak = 0`, `is_at_risk = false`, clear `streak_start_date`. Write `UserStreakEvent { event_type: STREAK_LOST, streak_value: 0, week_date: previousMonday }`.
5. Return `atRiskUsers`. Cron enqueues a `first-notify` BullMQ job per user via `notifyQueue.addBulk(...)`.

**First notify BullMQ processor (`StreakNotificationProcessor`):**

1. Receives `{ userId }` job data.
2. Sends push: "Don't lose your streak! Book a class to keep your run going."
3. Sets `first_notified_at = now()` on the user's `UserStreak` row.
4. BullMQ retries automatically on push service failure.

**Second notification handler (`STREAK_SECOND_NOTIFY_CRON` -- e.g. Thursday 00:05):**

1. Find users: `is_at_risk = true AND first_notified_at IS NOT NULL AND second_notified_at IS NULL`.
2. These are users who were warned but still haven't attended (because `handleClassAttended` would have cleared `is_at_risk` if they had).
3. Send push: "Your streak is about to end! Book now to keep going."
4. Set `second_notified_at = now()`.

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

```typescript
interface StreakResponseDto {
  current_streak: number; // 0 if no active streak
  longest_streak: number; // all-time best
  streak_start_date: string | null;
  is_at_risk: boolean; // true = 1 missed week, grace active
  show_streak: boolean; // true when Activity COUNT(BOOKING_ATTENDED) >= 3
  progress_segments: number; // current_streak capped at 10 for progress bar
  progress_total: number; // always 10
  state: 'empty' | 'active' | 'at_risk' | 'ended';
  message: {
    title: string;
    subtitle: string;
  };
}
```

The `state` and `message` fields allow the frontend to pick the correct Figma variant:

- `empty`: `current_streak === 0 AND longest_streak === 0` -- "No streak yet" / "Attend a class to start your first streak."
- `active`: `current_streak >= 1` -- "You're on a X-week streak" / "One class this week keeps it going" or "Great consistency."
- `at_risk`: `is_at_risk === true` -- "Don't lose your streak!" / "Book a class to keep your run going."
- `ended`: `current_streak === 0 AND longest_streak > 0` -- "Ready to start a new run?" / "Your longest streak was X weeks." Edge case: when `longest_streak === 1`, use "You attended for 1 week before. Ready to keep going?" to avoid the awkward "Your longest streak was 1 week."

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

  Note over Cron: Streak Check cron fires
  Cron->>Streak: processWeeklyStreakCheck()
  Streak->>DB: Batch update is_at_risk, reset lost streaks
  Streak-->>Cron: done

  Note over Cron: First Notification cron fires
  Cron->>Streak: getAtRiskUsers('first')
  Streak->>DB: SELECT WHERE is_at_risk AND first_notified_at IS NULL
  Streak-->>Cron: users[]
  loop each batch
    Cron->>Notif: create(push notification)
    Notif->>DB: INSERT Notification
    Notif->>Push: sendToUser via Expo
    Cron->>DB: UPDATE SET first_notified_at=now()
  end

  Note over Cron: Second Notification cron fires (e.g. 2 days later)
  Cron->>Streak: getAtRiskUsers('second')
  Streak->>DB: SELECT WHERE is_at_risk AND first_notified_at IS NOT NULL AND second_notified_at IS NULL
  Note over DB: Users who attended after first notify are excluded because handleClassAttended cleared is_at_risk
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
- **Index on `last_attended_week`**: Used by the Monday cron to find users who missed last week.

---

## 7. Migration Strategy for Existing Users

A one-time backfill script scans `Activity` records to build `UserStreak` and `UserStreakEvent` rows for all existing users. It must compute **all** fields, not just streak counts -- otherwise users whose `last_attended_week` is 7-14 days ago at script run time would start with `is_at_risk = false` and require two cron cycles before being correctly handled.

Steps:

1. Query all users who have at least one `BOOKING_ATTENDED` activity.
2. For each user, order attended weeks chronologically and compute:

- `current_streak` and `longest_streak` from consecutive week sequences
- `last_attended_week` (most recent attended Monday in UTC)
- `streak_start_date` (Monday of the week the current streak started)
- `is_at_risk`: set to `true` if `last_attended_week` is exactly 1 week before the script's run-time Monday (user missed last week but is still in grace); `false` otherwise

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
- `src/streak/streak-cron.service.ts` -- Monday/Thursday cron handlers
- `src/streak/streak.controller.ts` -- REST endpoint
- `src/streak/dto/streak-response.dto.ts` -- Response shape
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
