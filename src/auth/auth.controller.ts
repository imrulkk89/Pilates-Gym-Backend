import { Body, Controller, Post, Request } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterUserDTO } from './dto/auth.register.dto';

@Controller('auth')
export class AuthController {
    constructor(private authService: AuthService){}

    @Post('register')
    async register(@Body() userData: RegisterUserDTO){
        return this.authService.register(userData)
    }
}
