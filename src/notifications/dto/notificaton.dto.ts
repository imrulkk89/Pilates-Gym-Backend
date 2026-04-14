export type NotificationDto = {
  user_id: string;
  title: string;
  description: string;
  meta_data?: Record<string, any>;
};
