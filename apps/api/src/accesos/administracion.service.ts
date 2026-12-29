import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import type { AccesoUsuarioInput, PersonaInput } from '@cf/shared';
import { EventsService } from '../events/events.service';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { AccesosService } from './accesos.service';

/** Reglas de lo que un administrador puede hacer con las cuentas y sus ingresos. */
@Injectable()
export class AdministracionService {
  constructor(
    private readonly usuarios: UsuariosService,
    private readonly accesos: AccesosService,
    private readonly events: EventsService,
  ) {}

  async ver(yo: Usuario) {
    const [usuarios, resumen, accesos] = await Promise.all([this.usuarios.listar(), this.accesos.resumen(), this.accesos.listar(90)]);
    const de = new Map(resumen.map((r) => [r.UsuarioId, r]));
    return {
      usuarios: usuarios.map((u) => ({
        Id: u.Id, Nombre: u.Nombre, Email: u.Email, FechaCreacion: u.FechaCreacion, Estado: u.Estado, Rol: u.Rol,
        Bloqueados: u.Bloqueados?.split(',').filter(Boolean) ?? [],
        UltimoIngreso: de.get(u.Id)?.Ultimo ?? null,
        Sesiones: de.get(u.Id)?.Sesiones ?? 0,
      })),
      accesos,
      sesionActual: yo.Sesion ?? null,
    };
  }

  /** La crea ya aceptada y devuelve su Id. */
  async crear({ Nombre, Email, Password, Rol, Bloqueados }: PersonaInput): Promise<number> {
    await this.exigirCorreoLibre(Email);
    const { usuario } = await this.usuarios.create({ nombre: Nombre, email: Email, passwordHash: await bcrypt.hash(Password, 10) });
    await this.usuarios.cambiarAcceso(usuario.Id, { Estado: 'A', Rol, Bloqueados });
    return usuario.Id;
  }

  async cambiar(yo: Usuario, id: number, { Password, ...datos }: AccesoUsuarioInput): Promise<void> {
    // Asi siempre queda un administrador que pueda entrar; su nombre y su correo si puede corregirlos
    if (id === yo.Id && (Password || datos.Estado || datos.Rol || datos.Bloqueados)) throw new ConflictException('No puede cambiar su propio acceso');
    if (datos.Email) await this.exigirCorreoLibre(datos.Email, id);
    if (!(await this.usuarios.findById(id))) throw new NotFoundException('Usuario no encontrado');
    if (Object.keys(datos).length) await this.usuarios.cambiarAcceso(id, datos);
    if (Password) await this.usuarios.cambiarClave(id, await bcrypt.hash(Password, 10));
    if (Password || (datos.Estado && datos.Estado !== 'A')) await this.accesos.cerrar({ UsuarioId: id });
    this.events.emitir(id, 'perfil'); // sus pantallas abiertas toman el cambio
  }

  async eliminar(yo: Usuario, id: number): Promise<void> {
    if (id === yo.Id) throw new ConflictException('No puede eliminar su propia cuenta');
    if (!(await this.usuarios.eliminar(id))) throw new NotFoundException('Usuario no encontrado');
    this.events.emitir(id, 'perfil');
  }

  async cerrarSesion(id: number): Promise<void> {
    const acceso = await this.accesos.porId(id);
    if (!acceso) throw new NotFoundException('Sesión no encontrada');
    await this.accesos.cerrar({ Id: id });
    this.events.emitir(acceso.UsuarioId, 'perfil');
  }

  /** Una sesion abierta no se borra: primero se cierra, para que quede claro que dejo de servir. */
  async eliminarIngreso(id: number): Promise<void> {
    const acceso = await this.accesos.porId(id);
    if (!acceso) throw new NotFoundException('Registro no encontrado');
    if (this.accesos.vigente(acceso)) throw new ConflictException('La sesión sigue abierta. Ciérrela antes de eliminar el registro.');
    await this.accesos.eliminar(id);
  }

  private async exigirCorreoLibre(email: string, propio?: number): Promise<void> {
    const otro = await this.usuarios.findByEmail(email);
    if (otro && otro.Id !== propio) throw new ConflictException('Ya existe una cuenta con ese correo');
  }
}
