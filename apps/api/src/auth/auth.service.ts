import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { demasiados, Limite } from '../common/limite';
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

/** Lo que tarda comprobar una contrasena, tambien si el correo no existe: el tiempo no debe delatarlo. */
const SIN_CUENTA = bcrypt.hashSync(randomBytes(16).toString('hex'), 10);
const CUARTO = 15 * 60_000;

@Injectable()
export class AuthService {
  /** Por cuenta: pocos desde una misma direccion, y mas en total para que nadie pueda dejar fuera al dueño */
  private readonly intentos = new Limite(6, CUARTO);
  private readonly intentosTotales = new Limite(40, CUARTO);

  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly jwtService: JwtService,
    readonly accesos: AccesosService,
    readonly google: GoogleService,
    private readonly events: EventsService,
  ) {}

  private limitar(accion: string, email: string, { ip = '' }: Origen): string {
    const cuenta = `${accion}|${email.trim().toLowerCase()}`;
    const clave = `${cuenta}|${ip}`;
    const espera = this.intentos.gastar(clave) || this.intentosTotales.gastar(cuenta);
    if (espera) throw demasiados('Demasiados intentos', espera);
    return clave;
  }

  /** Pide una cuenta: queda pendiente hasta que la acepten. Si el correo ya tiene una, responde lo mismo y no cambia nada. */
  async registrar(dto: RegistroInput, origen: Origen): Promise<{ pendiente: boolean }> {
    this.limitar('registro', dto.Email, origen);
    const passwordHash = await bcrypt.hash(dto.Password, 10);
    if (await this.usuariosService.findByEmail(dto.Email)) return { pendiente: true };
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
    this.limitar('google', email, origen);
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
    const sesion = await this.accesos.registrar(usuario.Id, 'INGRESO', metodo, origen);
    if (sesion) await this.accesos.unaPorEquipo(sesion, usuario.Id, origen);
    return this.buildAuthResponse(usuario, sesion);
  }

  /** Login: valida credenciales y devuelve token. */
  async login(dto: LoginInput, origen: Origen): Promise<AuthResponse> {
    const clave = this.limitar('login', dto.Email, origen); // antes de comprobar: asi tambien cuentan los simultaneos
    const usuario = await this.usuariosService.findByEmail(dto.Email);
    if (!usuario) {
      await bcrypt.compare(dto.Password, SIN_CUENTA);
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    const passwordValido = await bcrypt.compare(dto.Password, usuario.PasswordHash);
    if (!passwordValido) {
      await this.accesos.registrar(usuario.Id, 'CLAVE', 'C', origen);
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    this.intentos.olvidar(clave);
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
    const clave = this.limitar('clave', usuario.Email, origen);
    const guardado = await this.usuariosService.findByEmail(usuario.Email);
    if (!guardado || !(await bcrypt.compare(Actual, guardado.PasswordHash))) {
      await this.accesos.registrar(usuario.Id, 'CLAVE', 'C', origen);
      throw new BadRequestException('La contraseña actual no es correcta'); // con 401 la web cerraria la sesion
    }
    this.intentos.olvidar(clave);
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