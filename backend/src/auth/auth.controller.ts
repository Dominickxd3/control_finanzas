import { Body, Controller, Get, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegistroDto } from './dto/registro.dto';
import { LoginDto } from './dto/login.dto';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/* ============================================================================
   AUTH CONTROLLER - /api/auth
   ----------------------------------------------------------------------------
   - POST /auth/registro  : crear cuenta publica
   - POST /auth/login     : obtener token publica
   - GET  /auth/perfil    : datos del usuario autenticado (JWT)
============================================================================ */

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('registro')
  registrar(@Body() dto: RegistroDto) {
    return this.authService.registrar(dto);
  }

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Get('perfil')
  async perfil(@CurrentUser() usuario: Usuario) {
    const datos = await this.authService.perfil(usuario);
    return { id: datos.Id, nombre: datos.Nombre, email: datos.Email };
  }
}