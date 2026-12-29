import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { googleSchema, loginSchema, registroSchema, ubicacionSchema, type GoogleInput, type LoginInput, type RegistroInput, type UbicacionInput } from '@cf/shared';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Origen } from '../accesos/accesos.service';
import { AuthService } from './auth.service';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/* ============================================================================
   AUTH CONTROLLER - /api/auth
   ----------------------------------------------------------------------------
   - POST /auth/registro  : pedir una cuenta (la acepta un administrador)
   - POST /auth/login     : obtener token publica
   - POST /auth/google    : lo mismo con el boton de Google
   - POST /auth/ubicacion : desde donde ingreso
   - POST /auth/salir     : cerrar la sesion
   - GET  /auth/perfil    : datos del usuario autenticado (JWT)
============================================================================ */

type Peticion = { ip: string; headers: Record<string, string | undefined> };
const origen = (r: Peticion): Origen => ({ ip: r.ip, navegador: r.headers['user-agent'] });

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('registro')
  registrar(@Body(new ZodPipe(registroSchema)) dto: RegistroInput, @Req() req: Peticion) {
    return this.authService.registrar(dto, origen(req));
  }

  @Public()
  @Post('login')
  login(@Body(new ZodPipe(loginSchema)) dto: LoginInput, @Req() req: Peticion) {
    return this.authService.login(dto, origen(req));
  }

  /** Lo que la pantalla de ingreso necesita saber antes de entrar. */
  @Public()
  @Get('config')
  config() {
    return { google: this.authService.google.clientId };
  }

  @Public()
  @Post('google')
  conGoogle(@Body(new ZodPipe(googleSchema)) { Token }: GoogleInput, @Req() req: Peticion) {
    return this.authService.conGoogle(Token, origen(req));
  }

  @Post('ubicacion')
  @HttpCode(200)
  async ubicacion(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(ubicacionSchema)) dto: UbicacionInput) {
    if (usuario.Sesion) await this.authService.accesos.ubicar(usuario.Sesion, usuario.Id, dto);
    return { mensaje: 'Ubicación registrada' };
  }

  @Post('salir')
  @HttpCode(200)
  async salir(@CurrentUser() usuario: Usuario) {
    if (usuario.Sesion) await this.authService.accesos.cerrar({ Id: usuario.Sesion });
    return { mensaje: 'Sesión cerrada' };
  }

  @Get('perfil')
  async perfil(@CurrentUser() usuario: Usuario) {
    const datos = await this.authService.perfil(usuario);
    const sesion = usuario.Sesion ? await this.authService.accesos.porId(usuario.Sesion) : null;
    return {
      id: datos.Id, nombre: datos.Nombre, email: datos.Email,
      admin: datos.Rol === 'A',
      bloqueados: datos.Bloqueados?.split(',').filter(Boolean) ?? [],
      pedirUbicacion: !!sesion && sesion.Latitud === null && sesion.SinUbicacion === null,
    };
  }
}