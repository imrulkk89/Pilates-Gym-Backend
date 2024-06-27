import { IsNotEmpty, IsString } from "class-validator";

export class OfferClassDto {
    @IsNotEmpty()
    @IsString()
    studio_id: string;

    @IsNotEmpty()
    @IsString()
    weekday: string;
}