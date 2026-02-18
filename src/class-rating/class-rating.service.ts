import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateClassRatingDto } from './dto/create-class-rating.dto';
import { RequestSupportFollowUpDto } from './dto/request-support-follow-up.dto';
import * as Sentry from '@sentry/nestjs';
import { Booking, ClassRating } from '@prisma/client';
import { instanceToPlain } from 'class-transformer';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { format, toZonedTime } from 'date-fns-tz';

@Injectable()
export class ClassRatingService {
constructor(
    private readonly prismaService: PrismaService,
    private readonly socketlabsService: SocketlabsService,
) { }

async create(userId: string, dto: CreateClassRatingDto): Promise<ClassRating> {
    try {
        // check if booking exists and belongs to userId, and if rating already exists
        const booking = await this.prismaService.booking.findUnique({
            where: { id: dto.booking_id },
            include: {
                rating: {
                    select: { id: true },
                },
            }
        })

        // Extract only the fields we need for validation
        const bookingForValidation: Pick<Booking, 'user_id' | 'studio_id' | 'date'> | null = booking
            ? {
                user_id: booking.user_id,
                studio_id: booking.studio_id,
                date: booking.date,
            }
            : null;

        this.validateRatingRequest(bookingForValidation, userId, dto);

        // check if user has already submitted a rating for this booking
        if (booking?.rating) {
            throw new HttpException(
                'You have already submitted a rating for this class.',
                HttpStatus.CONFLICT,
            );
        }

        return this.prismaService.classRating.create({
            data: {
                class_content_rating: dto.class_content_rating,
                studio_experience_rating: dto.studio_experience_rating,
                comment: dto.comment,
                booking_id: dto.booking_id,
                user_id: userId,
            }
        });
    } catch (error) {
        // Check if this is an expected HTTP error that shouldn't be sent to Sentry
        const isExpectedError =
            error instanceof HttpException ||
            (error &&
                typeof error === 'object' &&
                'status' in error &&
                typeof (error as any).status === 'number' &&
                [
                    HttpStatus.NOT_FOUND,
                    HttpStatus.FORBIDDEN,
                    HttpStatus.CONFLICT,
                    HttpStatus.UNPROCESSABLE_ENTITY,
                ].includes((error as any).status));

        if (isExpectedError) {
            // Rethrow expected business errors without sending to Sentry
            throw error;
        }

        // Only send unexpected errors to Sentry
        Sentry.withScope((scope) => {
            scope.setTransactionName('ClassRatingService.create');

            // Set context with dto and tag with userId
            scope.setContext('CreateClassRatingDto', instanceToPlain(dto));
            scope.setTag('userId', userId);

            Sentry.captureException(error);
        });

        console.error('ClassRatingService.create: ', error);

        throw error;
    }
}

async requestSupportFollowUp(userId: string, dto: RequestSupportFollowUpDto) {
    // fetch user here 
    const user = await this.prismaService.user.findUnique({
        where: { id: userId },
    });
    if (!user) {
        throw new HttpException(
            'User not found.',
            HttpStatus.NOT_FOUND,
        );
    }
    const booking = await this.prismaService.booking.findUnique({
        where: { id: dto.booking_id },
        include: {
            studio: {
                select: {
                    id: true,
                    name: true,
                    timezone: true,
                },
            },
            user: {
                include: {
                    country: true,
                },
            },
            class: {
                include: {
                    class_type: {
                        select: {
                            id: true,
                            name: true,
                        },
                    },
                },
            },
            rating: true,
        },
    });

    if (!booking) {
        throw new HttpException(
            'The requested booking could not be found.',
            HttpStatus.NOT_FOUND,
        );
    }

    // Verify if the user id is matching with the booking user id
    if (booking.user_id !== userId) {
        throw new HttpException(
            'You are not authorized to request support follow-up for this booking.',
            HttpStatus.FORBIDDEN,
        );
    }

    if (!booking.rating) {
        throw new HttpException(
            'No rating found for this booking.',
            HttpStatus.NOT_FOUND,
        );
    }

    // populate these information to be sent to the email helper
    const rating = booking.rating;
    const fullName = `${booking.user.first_name}${booking.user.last_name ? ` ${booking.user.last_name}` : ''}`;
    
    // Format date and time using studio timezone
    const studioTimezone = booking.studio?.timezone || 'UTC';
    const bookingDateZoned = toZonedTime(booking.date, studioTimezone);
    const classDate = format(bookingDateZoned, 'dd-MMM-yyyy');
    const classTime = `${booking.class.start_time} - ${booking.class.end_time}`;
    
    const emailData = {
        user_first_name: booking.user.first_name,
        user_last_name: booking.user.last_name || null,
        review_date: rating.created_at,
        email_address: booking.user.email,
        name: fullName,
        phone_number: booking.user.phone || null,
        studio_name: booking.studio?.name || null,
        content_rating: rating.class_content_rating,
        studio_rating: rating.studio_experience_rating,
        comment: rating.comment || null,
        class_name: booking.class.class_type.name,
        class_date: classDate,
        class_time: classTime,
        class_studio: booking.studio?.name || null,
    };

    await this.socketlabsService.sendRequestSupportFollowUpEmail(emailData, booking.user);

    return true;
}

private validateRatingRequest(
    booking: Pick<Booking, 'user_id' | 'studio_id' | 'date'> | null,
    userId: string,
    dto: CreateClassRatingDto,
) {
    if (!booking) {
        throw new HttpException(
            'The requested booking could not be found.',
            HttpStatus.NOT_FOUND,
        );
    }
    if (booking.user_id !== userId) {
        throw new HttpException(
            'You are not authorized to rate this class',
            HttpStatus.FORBIDDEN,
        );
    }
    // booking.date already stored in UTC. Compare with current date timestamp in UTC.
    // TODO: use date-fns for checking a custom cutoff time towards the end of the class.
    const bookingDateTimestamp = new Date(booking.date).getTime();
    const nowTimestamp = Date.now();
    if (bookingDateTimestamp > nowTimestamp) {
        throw new HttpException(
            'You may only submit a rating for classes that have already taken place.',
            HttpStatus.UNPROCESSABLE_ENTITY,
        );
    }
}
}
