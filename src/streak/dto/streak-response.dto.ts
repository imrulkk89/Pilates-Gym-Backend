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
  show_streak: boolean;
  progress_segments: number;
  progress_total: number;
  state: StreakState;
  message: StreakMessageDto;
}
