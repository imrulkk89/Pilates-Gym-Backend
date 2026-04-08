export interface StreakMessageDto {
  title: string;
  subtitle: string;
}

export type StreakState = 'empty' | 'active' | 'at_risk' | 'ended';

/** v3 achievement strip — derived from `current_streak` only (see plan §1). */
export type StreakAchievementTier =
  | 'none'
  | 'spark'
  | 'habit'
  | 'ritual'
  | 'lifestyle';

export interface StreakResponseDto {
  current_streak: number;
  longest_streak: number;
  streak_start_date: string | null;
  is_at_risk: boolean;
  /**
   * True once the user has attended at least one class (i.e. a UserStreak row
   * exists). This is the frontend's single gate for showing or hiding the streak
   * widget — equivalent to `state !== 'empty'`. False only before the user's
   * first ever check-in.
   */
  show_streak: boolean;
  achievement_tier: StreakAchievementTier;
  next_tier: StreakAchievementTier | null;
  weeks_until_next_tier: number | null;
  /** v3 milestone line; null when not applicable (e.g. no active streak or max tier). */
  milestone_subtitle: string | null;
  state: StreakState;
  message: StreakMessageDto;
}
