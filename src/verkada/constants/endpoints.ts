export const VERKADA_ENDPOINTS = {
  TOKEN: 'token',
  CORE_USER: 'core/v1/user',
  ACCESS_GROUPS_ADD_USER: 'access/v1/access_groups/group/user',
  GROUPS_REMOVE_USER: 'groups', // Base path for groups, append /${groupId}/users/${userId}
} as const;