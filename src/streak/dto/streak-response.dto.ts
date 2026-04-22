export interface StreakMessageDto {
  title: string;
  subtitle: string;
}

export type StreakState = 'empty' | 'active' | 'at_risk' | 'ended';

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
  state: StreakState;
  message: StreakMessageDto;
}
