import { PrismaClient } from '@pronto-pilates/pronto-database';
import axios from 'axios';

export default async function createKisiMember(
  userId: string,
  prisma: PrismaClient,
) {
  const url = `${process.env.KISI_API_ENDPOINT}/users`;
  const config = {
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `KISI-LOGIN ${process.env.KISI_API_KEY}`,
    },
  };
  let kisiMember: any;
  const existingMembers = await axios.get(
    `${url}?query=johnsmith@gmail.com`,
    config,
  );

  if (existingMembers?.data?.length > 0) {
    kisiMember = existingMembers.data[0];
  } else {
    kisiMember = await axios.post(
      url,
      {
        user: {
          email: 'johnsmith@gmail.com',
          name: 'John Smith',
          send_emails: true,
          confirm: true,
        },
      },
      config,
    );
  }

  await prisma.user.update({
    where: { id: userId },
    data: { kisi_id: kisiMember.id },
  });
}
