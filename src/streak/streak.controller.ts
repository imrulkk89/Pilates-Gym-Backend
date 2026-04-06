import { Controller, Get, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import {
  UserStudio,
  UserStudioPipe,
  UserWithStudio,
} from 'src/common/pipes/user-studio.pipe';
import { StreakService } from './streak.service';

@Controller('streak')
export class StreakController {
  constructor(private readonly streakService: StreakService) {}

  @UseGuards(AccessTokenGuard)
  @Get()
  getStreak(@UserStudio(UserStudioPipe) userWithStudio: UserWithStudio) {
    return this.streakService.getStreakData(userWithStudio.userId);
  }
}
