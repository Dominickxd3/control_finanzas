import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import {
  cerrarSesionesSchema, claveSchema, googleSchema, loginSchema, nombreSchema, registroSchema, ubicacionSchema,
  type CerrarSesionesInput, type ClaveInput, type GoogleInput, type LoginInput, type NombreInput, type RegistroInput, type UbicacionInput,
} from '@cf/shared';
import { origenDe as origen, type Peticion } from '../common/origen';
import { ZodPipe } from '../common/pipes/zod.pipe';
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
   - GET  /auth/actividad : sigue usando la pagina
   - GET  /auth/perfil    : datos del usuario autenticado (JWT)
   - PATCH /auth/perfil   : cambiar su nombre
   - POST /auth/clave     : cambiar su contrasena
   - GET  /auth/sesiones  : donde tiene la cuenta abierta
   - POST /auth/sesiones/cerrar : cerrar una o todas las demas
============================================================================ */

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
    return this.authService.login(dto, { ...origen(req), equipo: dto.Equipo });
  }

  /** Lo que la pantalla de ingreso necesita saber antes de entrar. */
  @Public()
  @Get('config')
  config() {
    return { google: this.authService.google.clientId };
  }

  @Public()
  @Post('google')
  conGoogle(@Body(new ZodPipe(googleSchema)) { Token, Equipo }: GoogleInput, @Req() req: Peticion) {
    return this.authService.conGoogle(Token, { ...origen(req), equipo: Equipo });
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

  /** La persona sigue usando la pagina aunque no consulte nada: la guardia ya renovo su sesion. */
  @Get('actividad')
  actividad() {
    return { activa: true };
  }

  @Get('perfil')
  async perfil(@CurrentUser() usuario: Usuario) {
    const datos = await this.authService.perfil(usuario);
    const sesion = usuario.Sesion ? await this.authService.accesos.porId(usuario.Sesion) : null;
    return {
      id: datos.Id, nombre: datos.Nombre, email: datos.Email, desde: datos.FechaCreacion,
      admin: datos.Rol === 'A' && !usuario.Soporte,
      bloqueados: datos.Bloqueados?.split(',').filter(Boolean) ?? [],
      pedirUbicacion: !!sesion && sesion.Latitud === null && sesion.SinUbicacion === null,
    };
  }

  @Patch('perfil')
  async cambiarNombre(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(nombreSchema)) { Nombre }: NombreInput) {
    await this.authService.cambiarNombre(usuario, Nombre);
    return { nombre: Nombre };
  }

  @Post('clave')
  @HttpCode(200)
  async clave(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(claveSchema)) dto: ClaveInput, @Req() req: Peticion) {
    await this.authService.cambiarClave(usuario, dto, origen(req));
    return { mensaje: 'Contraseña cambiada' };
  }

  @Get('sesiones')
  async sesiones(@CurrentUser() usuario: Usuario) {
    return (await this.authService.accesos.deUsuario(usuario.Id)).map(({ Id, Fecha, Metodo, Navegador }) => ({ Id, Fecha, Metodo, Navegador, Actual: Id === usuario.Sesion }));
  }

  @Post('sesiones/cerrar')
  @HttpCode(200)
  async cerrarSesiones(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(cerrarSesionesSchema)) { Id }: CerrarSesionesInput) {
    return { cerradas: await this.authService.cerrarSesiones(usuario, Id) };
  }
}