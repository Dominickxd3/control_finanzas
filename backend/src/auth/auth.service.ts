import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsuariosService } from '../usuarios/usuarios.service';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { RegistroDto } from './dto/registro.dto';
import { LoginDto } from './dto/login.dto';
import { AuthResponse, JwtPayload } from './interfaces/auth.interface';

/* ============================================================================
   AUTH SERVICE
   ----------------------------------------------------------------------------
   Registro (hash bcrypt) y login (verificacion de hash) -> firma JWT.
   El token expira a los 7 dias.
============================================================================ */

@Injectable()
export class AuthService {
  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly jwtService: JwtService,
  ) {}

  /** Registro de nuevo usuario. Lanza 409 si el email ya existe. */
  async registrar(dto: RegistroDto): Promise<AuthResponse> {
    const existente = await this.usuariosService.findByEmail(dto.Email);
    if (existente) {
      throw new ConflictException('Ya existe un usuario con ese email');
    }

    const passwordHash = await bcrypt.hash(dto.Password, 10);
    const usuario = await this.usuariosService.create({
      nombre: dto.Nombre,
      email: dto.Email,
      passwordHash,
    });

    return this.buildAuthResponse(usuario);
  }

  /** Login: valida credenciales y devuelve token. */
  async login(dto: LoginDto): Promise<AuthResponse> {
    const usuario = await this.usuariosService.findByEmail(dto.Email);
    if (!usuario) {
      throw new UnauthorizedException('Email o contrasena incorrectos');
    }

    const passwordValido = await bcrypt.compare(dto.Password, usuario.PasswordHash);
    if (!passwordValido) {
      throw new UnauthorizedException('Email o contrasena incorrectos');
    }

    return this.buildAuthResponse(usuario);
  }

  /** Perfil del usuario autenticado. */
  async perfil(usuario: Usuario): Promise<Usuario> {
    // Re-carga sin el hash (findById) por seguridad
    const datos = await this.usuariosService.findById(usuario.Id);
    if (!datos) throw new UnauthorizedException('Usuario no encontrado');
    return datos;
  }

  private buildAuthResponse(usuario: Usuario): AuthResponse {
    const payload: JwtPayload = { sub: usuario.Id, email: usuario.Email };
    return {
      accessToken: this.jwtService.sign(payload),
      user: { id: usuario.Id, nombre: usuario.Nombre, email: usuario.Email },
    };
  }
}