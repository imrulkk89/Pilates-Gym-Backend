import { User } from '@prisma/client';

export const getFullName = (user: User): string => {
  return user.first_name + ' ' + user.last_name;
};
