import type { CambioSoporte } from '@cf/shared';
import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { exigirScript, faltaColumna, tieneDependientes } from '../common/columna';
import { EventsService } from '../events/events.service';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { AccesosService, type Origen } from './accesos.service';
import { Soporte, type AccionSoporte } from './entities/soporte.entity';

export const SCRIPT_SOPORTE = '024_soporte.sql';

/** Lo que lleva el token de una entrada de soporte: la sesion del administrador (`sid`) y su fila en Soportes (`sop`). */
export type TokenSoporte = { sub: number; adm: number; sid: number; sop: number };

/**
 * Entrar como otra persona, para ayudarla. Solo un administrador, sin limite de tiempo (hasta que salga o cierre su sesion) y anotado. Registra, elimina y corrige lo de ella;
 * su clave, sus conexiones y los permisos no (queCambia).
 * Cada peticion vuelve a comprobarlo todo: cerrar la sesion del administrador o bloquear la cuenta lo corta al instante.
 */
@Injectable()
export class SoporteService {
  private readonly log = new Logger(SoporteService.name);

  constructor(
    @InjectRepository(Soporte) private readonly repo: Repository<Soporte>,
    private readonly usuarios: UsuariosService,
    private readonly accesos: AccesosService,
    private readonly events: EventsService,
    private readonly jwt: JwtService,
  ) {}

  /** Lo que ve la propia persona: quien entro y cuando. */
  async estado(UsuarioId: number) {
    try {
      return { Disponible: true, Registro: await this.registro(UsuarioId) };
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return { Disponible: false, Registro: [] };
    }
  }

  /** Los ultimos 20, con el nombre de quien lo hizo. Lo mismo varias veces seguidas es uno solo, con `Veces`. */
  private async registro(UsuarioId: number) {
    const filas = await this.repo.find({ where: { UsuarioId }, order: { Id: 'DESC' }, take: 200 });
    const nombres = new Map<number, string>();
    for (const id of new Set(filas.map((f) => f.PorId))) nombres.set(id, (await this.usuarios.findById(id))?.Nombre ?? 'Cuenta eliminada');
    const lista: { Id: number; Por: string; Accion: AccionSoporte; Fecha: Date; Vence: Date | null; CerradaEn: Date | null; Veces: number }[] = [];
    for (const { Id, PorId, Accion, Fecha, Vence, CerradaEn } of filas) {
      const [Por, previa] = [nombres.get(PorId)!, lista.at(-1)];
      if (previa && Accion !== 'ENTRO' && previa.Accion === Accion && previa.Por === Por) previa.Veces++;
      else lista.push({ Id, Por, Accion, Fecha, Vence, CerradaEn, Veces: 1 });
    }
    return lista.slice(0, 20);
  }

  async entrar(admin: Usuario, id: number, origen: Origen) {
    if (id === admin.Id) throw new ConflictException('Ya está en su propia cuenta');
    const persona = await this.usuarios.findById(id);
    if (!persona) throw new NotFoundException('Usuario no encontrado');
    if (persona.Rol === 'A') throw new ForbiddenException('No se puede entrar a la cuenta de otro administrador');
    if (persona.Estado !== 'A' || !admin.Sesion) throw new ConflictException('Esta cuenta no está activa');
    const sop = await this.anotar(id, admin.Id, 'ENTRO', origen);
    this.events.emitir(id, 'soporte'); // lo ve al momento en su perfil
    this.events.emitir(admin.Id, `configuracion-${id}`);
    const datos: TokenSoporte = { sub: id, adm: admin.Id, sid: admin.Sesion, sop };
    return {
      accessToken: this.jwt.sign(datos),
      user: { id, nombre: persona.Nombre, email: persona.Email },
    };
  }

  /** La cuenta que se esta mirando, o null si algo de lo que lo permitia ya no se cumple. */
  async validar({ sub, adm, sid, sop }: TokenSoporte): Promise<Usuario | null> {
    if (![sub, adm, sid, sop].every(Number.isInteger)) return null; // sin un dato, la consulta traeria cualquier fila
    const [admin, persona, entrada] = await Promise.all([this.usuarios.findById(adm), this.usuarios.findById(sub), this.repo.findOneBy({ Id: sop })]);
    if (admin?.Rol !== 'A' || admin.Estado !== 'A' || persona?.Estado !== 'A' || persona.Rol === 'A') return null;
    if (entrada?.Accion !== 'ENTRO' || entrada.UsuarioId !== sub || entrada.PorId !== adm || entrada.CerradaEn) return null;
    if (!(await this.accesos.abierta(sid, adm))) return null;
    return Object.assign(persona, { Rol: 'U' as const, Soporte: sop });
  }

  async salir(usuario: Usuario): Promise<void> {
    if (!usuario.Soporte) throw new ConflictException('No está en modo soporte');
    await this.repo.update({ Id: usuario.Soporte, CerradaEn: IsNull() }, { CerradaEn: new Date() });
    this.events.emitir(usuario.Id, 'soporte');
  }

  /** Lo que cambio dentro de la cuenta. null: falta 026 y solo consta que entro. */
  async anotarCambio({ Id, Soporte: entrada }: Usuario, Accion: CambioSoporte, origen: Origen): Promise<number | null> {
    const fila = await this.repo.findOneBy({ Id: entrada });
    if (!fila) throw new ForbiddenException('La entrada a esta cuenta ya no es válida');
    return this.anotar(Id, fila.PorId, Accion, origen).catch((e) => {
      if (!tieneDependientes(e)) throw e; // 547: la tabla aun no acepta esta accion
      this.log.warn('Falta ejecutar database/026_cambios_soporte.sql: no se anota que cambia el administrador');
      return null;
    });
  }

  async quitarCambio(Id: number): Promise<void> {
    await this.repo.delete({ Id });
  }

  /** Se anota antes de hacerlo: sin registro no se hace. */
  async anotar(UsuarioId: number, PorId: number, Accion: AccionSoporte, { ip, navegador }: Origen, Vence: Date | null = null): Promise<number> {
    const fila = await this.repo
      .save(this.repo.create({ UsuarioId, PorId, Accion, Vence, CerradaEn: null, Ip: ip?.slice(0, 45) ?? null, Navegador: navegador?.slice(0, 300) ?? null }))
      .catch((e) => exigirScript(e, SCRIPT_SOPORTE));
    return fila.Id;
  }
}
