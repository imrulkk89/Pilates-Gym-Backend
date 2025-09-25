import { Test, TestingModule } from '@nestjs/testing';
import { ClassRatingService } from './class-rating.service';
import { PrismaService } from '../prisma/prisma.service';
import { HttpException, HttpStatus } from '@nestjs/common';
import { CreateClassRatingDto } from './dto/create-class-rating.dto';

describe('ClassRatingService', () => {
  let service: ClassRatingService;
  let prisma: PrismaService;

  const mockBookingRecord = {
    id: 'dccd3682-b7fd-408a-9ddf-efd8423808ab',
    class_id: 'dd8a0905-8d4b-43b9-b81f-a5cae073d22c',
    studio_id: 'e86fa55b-62a1-436b-989d-1595313888c8',
    user_id: 'b9c1c8e5-9c11-47a8-aa5c-d5d3d50acdf7',
    date: '2025-09-25T10:15:00.000Z',
    invoice_id: null,
    is_waitlist: false,
    waitlist_position: null,
    credit_history_id: '04c8035d-b755-40b9-a9a4-8f39ff7f7451',
    created_at: '2025-09-19T14:29:59.285Z',
    updated_at: '2025-09-19T14:29:59.285Z',
    deleted_at: null,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClassRatingService,
        {
          provide: PrismaService,
          useValue: {
            booking: {
              findUnique: jest.fn(),
            },
            classRating: {
              findUnique: jest.fn(),
              create: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<ClassRatingService>(ClassRatingService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  describe('create', () => {
    it('should throw NOT_FOUND if booking does not exist', async () => {
      (prisma.booking.findUnique as jest.Mock).mockResolvedValue(null);

      const dto: CreateClassRatingDto = {
        booking_id: 'booking-123',
        class_content_rating: 5,
        studio_experience_rating: 4,
      };

      await expect(service.create('user-123', dto)).rejects.toThrow(
        new HttpException(
          'The requested booking could not be found.',
          HttpStatus.NOT_FOUND,
        ),
      );
    });

    it('should throw FORBIDDEN if booking belongs to a different user', async () => {
      (prisma.booking.findUnique as jest.Mock).mockResolvedValue(mockBookingRecord);

      const dto: CreateClassRatingDto = {
        booking_id: mockBookingRecord.id,
        class_content_rating: 5,
        studio_experience_rating: 4,
      };

      await expect(service.create('different-user-id', dto)).rejects.toThrow(
        new HttpException(
          'You are not authorized to rate this class',
          HttpStatus.FORBIDDEN,
        ),
      );
    });

    it('should throw UNPROCESSABLE_ENTITY if booking is in the future', async () => {
      // Arrange: force booking date to be in the future
      const futureBooking = { ...mockBookingRecord, date: new Date(Date.now() + 86400000).toISOString() };
      (prisma.booking.findUnique as jest.Mock).mockResolvedValue(futureBooking);

      const dto: any = {
        booking_id: mockBookingRecord.id,
        class_content_rating: 5,
        studio_experience_rating: 4,
      };

      // Act & Assert
      await expect(service.create(mockBookingRecord.user_id, dto)).rejects.toThrow(
        new HttpException(
          'You may only submit a rating for classes that have already taken place.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        ),
      );
    });

    it('should throw CONFLICT if rating already exists for the same booking and user', async () => {
      const pastBooking = {
        ...mockBookingRecord,
        date: new Date(Date.now() - 86400000).toISOString(), // yesterday
      };

      (prisma.booking.findUnique as jest.Mock).mockResolvedValue(pastBooking);
      (prisma.classRating.findUnique as jest.Mock).mockResolvedValue({ id: 'existing-rating-id' });

      const dto: any = {
        booking_id: mockBookingRecord.id,
        class_content_rating: 5,
        studio_experience_rating: 4,
      };

      // Act & Assert
      await expect(service.create(mockBookingRecord.user_id, dto)).rejects.toThrow(
        new HttpException(
          'You have already submitted a rating for this class.',
          HttpStatus.CONFLICT,
        ),
      );
    });

    it('should create a rating successfully when all validations pass', async () => {
      // Arrange: booking in the past
      const pastBooking = {
        ...mockBookingRecord,
        date: new Date(Date.now() - 86400000).toISOString(), // yesterday
      };

      (prisma.booking.findUnique as jest.Mock).mockResolvedValue(pastBooking);
      (prisma.classRating.findUnique as jest.Mock).mockResolvedValue(null);

      const createdRating = {
        id: 'new-rating-id',
        class_content_rating: 5,
        studio_experience_rating: 4,
        comment: 'Great class!',
        booking_id: pastBooking.id,
        user_id: pastBooking.user_id,
        created_at: new Date(),
        updated_at: new Date(),
      };

      (prisma.classRating.create as jest.Mock).mockResolvedValue(createdRating);

      const dto: any = {
        booking_id: pastBooking.id,
        class_content_rating: 5,
        studio_experience_rating: 4,
        comment: 'Great class!',
      };

      // Act
      const result = await service.create(pastBooking.user_id, dto);

      // Assert
      expect(result).toEqual(createdRating);
      expect(prisma.booking.findUnique).toHaveBeenCalledWith({
        where: { id: dto.booking_id },
        select: { user_id: true, studio_id: true, date: true },
      });
      expect(prisma.classRating.findUnique).toHaveBeenCalledWith({
        where: {
          booking_id_user_id: {
            booking_id: dto.booking_id,
            user_id: pastBooking.user_id,
          },
        },
        select: { id: true },
      });
      expect(prisma.classRating.create).toHaveBeenCalledWith({
        data: {
          class_content_rating: dto.class_content_rating,
          studio_experience_rating: dto.studio_experience_rating,
          comment: dto.comment,
          booking_id: dto.booking_id,
          user_id: pastBooking.user_id,
        },
      });
    });

  });
});
