import { UserSessions } from '@prisma/client';
import { DeepPartial } from 'test/utils/deep-partial';

export const buildUserSession = (
  overrides: DeepPartial<UserSessions> = {},
): UserSessions => {
  return {
    id: 'session-1',
    user_id: 'user-1',
    refresh_token: '$argon2id$hashed-refresh-token',
    previous_refresh_token: null,
    token_rotated_at: null,
    device_name: null,
    ip_address: null,
    last_active_at: new Date('2030-01-01T00:00:00.000Z'),
    expires_at: new Date('2030-04-01T00:00:00.000Z'),
    created_at: new Date('2030-01-01T00:00:00.000Z'),
    ...overrides,
  };
};
