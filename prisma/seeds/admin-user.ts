import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

export default async function createAdmin(prisma: PrismaClient) {
  const password = 'reformerpilates';

  const salt = await bcrypt.genSalt();
  const dbPassword = await bcrypt.hash(password, salt);

  const admin = await prisma.adminUser.create({
    data: {
      email: 'admin@pronto.com',
      password: dbPassword,
      first_name: 'Pronto',
      last_name: 'Pilates',
      role: Role.SUPER_ADMIN,
    },
  });

  console.log(admin);
}
