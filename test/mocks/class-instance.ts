import { ClassInstance } from '@pronto-pilates/pronto-database';

export const mockInstance: ClassInstance = {
  id: '123',
  class_template_id: '123',
  class_type_id: '123',
  start_time: '09:00',
  end_time: '09:45',
  start_date: new Date('2024-01-01T09:00:00Z'),
  end_date: new Date('2024-01-01T09:45:00Z'),
  class_size: 1,
  auto_created: true,
  created_at: new Date(),
  updated_at: new Date(),
  is_deleted: false,
};

export const mockDeletedInstance: ClassInstance = {
  ...mockInstance,
  is_deleted: true,
};
