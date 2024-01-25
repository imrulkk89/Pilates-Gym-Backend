import { Survey } from '@prisma/client';

export class Survery implements Survey {
  id: number;
  option: string;
  description: string;
  enable: boolean;
}
