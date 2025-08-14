import { User } from '@pronto-pilates/pronto-database';

export const getFullName = (user: User): string => {
  return user.first_name + ' ' + user.last_name;
};
