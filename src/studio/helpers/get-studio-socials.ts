import { HomeStudio } from '@prisma/client';

export default function getStudioSocials(studio: HomeStudio) {
  const socials: { type: string; url: string }[] = [];
  if (studio.facebook) socials.push({ type: 'facebook', url: studio.facebook });
  if (studio.instagram)
    socials.push({ type: 'instagram', url: studio.instagram });
  return socials;
}
