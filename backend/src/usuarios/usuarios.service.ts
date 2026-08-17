import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario } from './entities/usuario.entity';

/* ============================================================================
   USUARIOS SERVICE
   ----------------------------------------------------------------------------
   Acceso a la tabla Usuarios. PasswordHash tiene select:false en la entidad,
   por lo que las consultas normales nunca devuelven el hash.
============================================================================ */

@Injectable()
export class UsuariosService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuariosRepository: Repository<Usuario>,
  ) {}

  /** Busca un usuario por email (incluye PasswordHash para login). */
  async findByEmail(email: string): Promise<Usuario | null> {
    return this.usuariosRepository
      .createQueryBuilder('u')
      .addSelect('u.PasswordHash')
      .where('LOWER(u.Email) = LOWER(:email)', { email })
      .getOne();
  }

  /** Busca por Id (sin hash). */
  async findById(id: number): Promise<Usuario | null> {
    return this.usuariosRepository.findOneBy({ Id: id });
  }

  /** Crea el registro. FechaCreacion la completa SQL Server con su DEFAULT. */
  async create(data: {
    nombre: string;
    email: string;
    passwordHash: string;
  }): Promise<Usuario> {
    const usuario = this.usuariosRepository.create({
      Nombre: data.nombre,
      Email: data.email,
      PasswordHash: data.passwordHash,
    });
    return this.usuariosRepository.save(usuario);
  }
}