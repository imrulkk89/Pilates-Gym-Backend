import { HomeStudio } from '@prisma/client';

export class Studio implements HomeStudio {
    id: number;

    name: string;

    seat: number;

    occupied: number;

    created_at: Date;

    updated_at: Date;
}
