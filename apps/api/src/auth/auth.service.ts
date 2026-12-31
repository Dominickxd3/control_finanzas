import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsuariosService } from '../usuarios/usuarios.service';
import { Usuario } from '../usuarios/entities/usuario.entity';
import type { ClaveInput, LoginInput, RegistroInput } from '@cf/shared';
import { AccesosService, type Origen } from '../accesos/accesos.service';
import { EventsService } from '../events/events.service';
import { GoogleService } from './google.service';
import { AuthResponse, JwtPayload } from './interfaces/auth.interface';

/* ============================================================================
   AUTH SERVICE
   ----------------------------------------------------------------------------
   Registro (hash bcrypt) y login (verificacion de hash) -> firma JWT.
   El token expira a los 7 dias.
============================================================================ */

const NEGADO = {
  P: 'Su solicitud está pendiente. Podrá ingresar cuando el administrador la acepte.',
  R: 'El administrador no aceptó su solicitud.',
  B: 'Su acceso está bloqueado. Consulte con el administrador.',
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly jwtService: JwtService,
    readonly accesos: AccesosService,
    readonly google: GoogleService,
    private readonly events: EventsService,
  ) {}

  /** Pide una cuenta: queda pendiente hasta que la acepten. Lanza 409 si el email ya existe. */
  async registrar(dto: RegistroInput, origen: Origen): Promise<{ pendiente: boolean }> {
    const existente = await this.usuariosService.findByEmail(dto.Email);
    if (existente) {
      throw new ConflictException('Ya existe una cuenta con ese correo');
    }

    const passwordHash = await bcrypt.hash(dto.Password, 10);
    return this.solicitar(dto.Nombre, dto.Email, passwordHash, 'C', origen);
  }

  private async solicitar(nombre: string, email: string, passwordHash: string, metodo: 'C' | 'G', origen: Origen) {
    const { usuario, pendiente } = await this.usuariosService.create({ nombre, email, passwordHash });
    await this.accesos.registrar(usuario.Id, 'SOLICITUD', metodo, origen);
    if (pendiente) for (const id of await this.usuariosService.administradores()) this.events.emitir(id, 'administracion');
    return { pendiente };
  }

  /** Google ya confirmo que el correo es suyo. Si no tiene cuenta, la pide. */
  async conGoogle(token: string, origen: Origen): Promise<AuthResponse> {
    const { email, nombre } = await this.google.identidad(token);
    const sinClave = () => bcrypt.hash(randomBytes(32).toString('base64'), 10);
    let usuario = await this.usuariosService.findByEmail(email);
    if (!usuario) {
      const { pendiente } = await this.solicitar(nombre, email, await sinClave(), 'G', origen);
      if (pendiente) throw new ForbiddenException('Solicitud enviada. Podrá ingresar cuando el administrador la acepte.');
      usuario = (await this.usuariosService.findByEmail(email))!;
    } else if (usuario.Estado === 'P') {
      // Alguien mas pudo pedir la cuenta con este correo: esa contrasena deja de servir
      await this.usuariosService.cambiarClave(usuario.Id, await sinClave());
    }
    return this.entrar(usuario, 'G', origen);
  }

  /** Solo entra quien fue aceptado; todo intento queda anotado. */
  private async entrar(usuario: Usuario, metodo: 'C' | 'G', origen: Origen): Promise<AuthResponse> {
    const estado = usuario.Estado ?? 'A'; // sin 010 no hay solicitudes
    if (estado !== 'A') {
      await this.accesos.registrar(usuario.Id, 'NEGADO', metodo, origen);
      throw new ForbiddenException(NEGADO[estado]);
    }
    return this.buildAuthResponse(usuario, await this.accesos.registrar(usuario.Id, 'INGRESO', metodo, origen));
  }

  /** Login: valida credenciales y devuelve token. */
  async login(dto: LoginInput, origen: Origen): Promise<AuthResponse> {
    const usuario = await this.usuariosService.findByEmail(dto.Email);
    if (!usuario) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    const passwordValido = await bcrypt.compare(dto.Password, usuario.PasswordHash);
    if (!passwordValido) {
      await this.accesos.registrar(usuario.Id, 'CLAVE', 'C', origen);
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    return this.entrar(usuario, 'C', origen);
  }

  /** Perfil del usuario autenticado. */
  async perfil(usuario: Usuario): Promise<Usuario> {
    // Re-carga sin el hash (findById) por seguridad
    const datos = await this.usuariosService.findById(usuario.Id);
    if (!datos) throw new UnauthorizedException('Usuario no encontrado');
    return datos;
  }

  async cambiarNombre(usuario: Usuario, Nombre: string): Promise<void> {
    await this.usuariosService.cambiarAcceso(usuario.Id, { Nombre });
    this.events.emitir(usuario.Id, 'perfil');
  }

  /** Pide la actual aunque la sesion este abierta, y cierra las demas. */
  async cambiarClave(usuario: Usuario, { Actual, Nueva }: ClaveInput, origen: Origen): Promise<void> {
    const guardado = await this.usuariosService.findByEmail(usuario.Email);
    if (!guardado || !(await bcrypt.compare(Actual, guardado.PasswordHash))) {
      await this.accesos.registrar(usuario.Id, 'CLAVE', 'C', origen);
      throw new BadRequestException('La contraseña actual no es correcta'); // con 401 la web cerraria la sesion
    }
    await this.usuariosService.cambiarClave(usuario.Id, await bcrypt.hash(Nueva, 10));
    await this.cerrarSesiones(usuario);
  }

  /** Una de las suyas o, sin Id, todas menos la que esta usando. */
  async cerrarSesiones(usuario: Usuario, Id?: number): Promise<number> {
    const suyas = (await this.accesos.deUsuario(usuario.Id)).filter((a) => (Id ? a.Id === Id : a.Id !== usuario.Sesion));
    if (Id && !suyas.length) throw new NotFoundException('Esa sesión ya no está abierta');
    for (const a of suyas) await this.accesos.cerrar({ Id: a.Id });
    if (suyas.length) this.events.emitir(usuario.Id, 'perfil'); // las pantallas cerradas salen al momento
    return suyas.length;
  }

  private buildAuthResponse(usuario: Usuario, sid: number | null): AuthResponse {
    const payload: JwtPayload = { sub: usuario.Id, email: usuario.Email, ...(sid ? { sid } : {}) };
    return {
      accessToken: this.jwtService.sign(payload),
      user: { id: usuario.Id, nombre: usuario.Nombre, email: usuario.Email },
    };
  }
}