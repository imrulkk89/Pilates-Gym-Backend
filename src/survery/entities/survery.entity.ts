import { Survey } from '@prisma/client';

export class Survery implements Survery {
    id: number;

    options: string;

    descrition: string;

    enable: boolean;
}
