import { IsNotEmpty, IsNumber, IsObject, IsString, ValidateNested } from "class-validator";
import { Type } from "class-transformer";

/**
 * DTO for geographic coordinates validation
 */
export class CoordinatesDto {
    @IsNotEmpty({ message: 'latitude is required and cannot be empty' })
    @IsNumber({}, { message: 'latitude must be a number' })
    latitude: number;

    @IsNotEmpty({ message: 'longitude is required and cannot be empty' })
    @IsNumber({}, { message: 'longitude must be a number' })
    longitude: number;
}

/**
 * Request body DTO for door unlock endpoint.
 */
export class UnlockDoorRequestDto {
    @IsNotEmpty({ message: 'door_id is required and cannot be empty' })
    @IsString({ message: 'door_id must be a string' })
    door_id: string;

    @IsNotEmpty({ message: 'studio_id is required and cannot be empty' })
    @IsString({ message: 'studio_id must be a string' })
    studio_id: string;

    @IsNotEmpty({ message: 'coordinates is required and cannot be empty' })
    @IsObject({ message: 'coordinates must be an object' })
    @ValidateNested()
    @Type(() => CoordinatesDto)
    coordinates: CoordinatesDto;
}