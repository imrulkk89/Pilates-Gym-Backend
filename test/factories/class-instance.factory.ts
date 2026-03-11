import { ClassInstance, ClassTemplate, WeekDay } from '@prisma/client';
import { DeepPartial } from 'test/utils/deep-partial';

export const buildClassInstance = (
  overrides: DeepPartial<ClassInstance> = {},
): ClassInstance => {
  const now = new Date();

  return {
    id: 'class-instance-1',
    class_template_id: 'class-template-1',
    class_type_id: 'class-type-1',
    start_time: '10:00',
    end_time: '10:45',
    start_date: new Date('2030-01-10T23:00:00.000Z'),
    end_date: new Date('2030-01-10T23:45:00.000Z'),
    class_size: 12,
    auto_created: true,
    is_deleted: false,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
};

export const buildClassTemplate = (
  overrides: DeepPartial<ClassTemplate> = {},
): ClassTemplate => {
  const now = new Date();

  return {
    id: 'class-template-1',
    class_type_id: 'class-type-1',
    schedule_id: 'schedule-1',
    week_day: WeekDay.MONDAY,
    start_time: '10:00',
    end_time: '10:45',
    is_peak_class: false,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
};
