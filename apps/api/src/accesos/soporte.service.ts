import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { exigirScript, faltaColumna } from '../common/columna';
import { EventsService } from '../events/events.service';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { AccesosService, type Origen } from './accesos.service';
import { Soporte, type AccionSoporte } from './entities/soporte.entity';

export const SCRIPT_SOPORTE = '024_soporte.sql';
const MINUTO = 60_000;
/** Lo que dura cada entrada del administrador, si el permiso no vence antes */
const DURA_MS = 30 * MINUTO;

/** Lo que lleva el token de una entrada de soporte: la sesion del administrador (`sid`) y su fila en Soportes (`sop`). */
export type TokenSoporte = { sub: number; adm: number; sid: number; sop: number };

/**
 * Entrar como otra persona, para ayudarla. Solo un administrador, solo si ella lo permitio, solo para mirar y por poco tiempo.
 * Cada peticion vuelve a comprobarlo todo: retirar el permiso o cerrar la sesion del administrador lo corta al instante.
 */
@Injectable()
export class SoporteService {
  constructor(
    @InjectRepository(Soporte) private readonly repo: Repository<Soporte>,
    private readonly usuarios: UsuariosService,
    private readonly accesos: AccesosService,
    private readonly events: EventsService,
    private readonly jwt: JwtService,
  ) {}

  /** Lo que ve la propia persona: si lo permite, hasta cuando y quien entro. */
  async estado(UsuarioId: number) {
    try {
      const [hasta, Registro] = [await this.usuarios.soporteHasta(UsuarioId), await this.registro(UsuarioId)];
      return { Disponible: true, Hasta: hasta && hasta > new Date() ? hasta : null, Registro };
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return { Disponible: false, Hasta: null, Registro: [] };
    }
  }

  /** Los ultimos 20, con el nombre de quien lo hizo. */
  private async registro(UsuarioId: number) {
    const filas = await this.repo.find({ where: { UsuarioId }, order: { Id: 'DESC' }, take: 20 });
    const nombres = new Map<number, string>();
    for (const id of new Set(filas.map((f) => f.PorId))) nombres.set(id, (await this.usuarios.findById(id))?.Nombre ?? 'Cuenta eliminada');
    return filas.map(({ Id, PorId, Accion, Fecha, Vence, CerradaEn }) => ({ Id, Por: nombres.get(PorId)!, Accion, Fecha, Vence, CerradaEn }));
  }

  /** La persona da permiso por unas horas, o lo retira con 0. */
  async permitir(usuario: Usuario, horas: number, origen: Origen): Promise<void> {
    const hasta = horas ? new Date(Date.now() + horas * 60 * MINUTO) : null;
    await this.anotar(usuario.Id, usuario.Id, horas ? 'PERMITIO' : 'RETIRO', origen, hasta);
    await this.usuarios.fijarSoporte(usuario.Id, hasta);
    if (!hasta) await this.repo.update({ UsuarioId: usuario.Id, Accion: 'ENTRO', CerradaEn: IsNull() }, { CerradaEn: new Date() });
    this.events.emitir(usuario.Id, 'soporte');
    for (const id of await this.usuarios.administradores()) this.events.emitir(id, `configuracion-${usuario.Id}`);
  }

  async entrar(admin: Usuario, id: number, origen: Origen) {
    if (id === admin.Id) throw new ConflictException('Ya está en su propia cuenta');
    const persona = await this.usuarios.findById(id);
    if (!persona) throw new NotFoundException('Usuario no encontrado');
    if (persona.Rol === 'A') throw new ForbiddenException('No se puede entrar a la cuenta de otro administrador');
    if (persona.Estado !== 'A' || !admin.Sesion) throw new ConflictException('Esta cuenta no está activa');
    const hasta = await this.usuarios.soporteHasta(id).catch((e) => exigirScript(e, SCRIPT_SOPORTE));
    if (!hasta || hasta <= new Date()) throw new ForbiddenException('Esta persona no ha dado permiso. Pídale que lo active en Mi perfil, Seguridad.');
    const vence = new Date(Math.min(hasta.getTime(), Date.now() + DURA_MS));
    const sop = await this.anotar(id, admin.Id, 'ENTRO', origen, vence);
    this.events.emitir(id, 'soporte'); // lo ve al momento en su perfil
    this.events.emitir(admin.Id, `configuracion-${id}`);
    const datos: TokenSoporte = { sub: id, adm: admin.Id, sid: admin.Sesion, sop };
    return {
      accessToken: this.jwt.sign(datos, { expiresIn: Math.max(1, Math.ceil((vence.getTime() - Date.now()) / 1000)) }),
      user: { id, nombre: persona.Nombre, email: persona.Email },
      vence,
    };
  }

  /** La cuenta que se esta mirando, o null si algo de lo que lo permitia ya no se cumple. */
  async validar({ sub, adm, sid, sop }: TokenSoporte): Promise<Usuario | null> {
    if (![sub, adm, sid, sop].every(Number.isInteger)) return null; // sin un dato, la consulta traeria cualquier fila
    const [admin, persona, entrada] = await Promise.all([this.usuarios.findById(adm), this.usuarios.findById(sub), this.repo.findOneBy({ Id: sop })]);
    const ahora = new Date();
    if (admin?.Rol !== 'A' || admin.Estado !== 'A' || persona?.Estado !== 'A' || persona.Rol === 'A') return null;
    if (entrada?.Accion !== 'ENTRO' || entrada.UsuarioId !== sub || entrada.PorId !== adm || entrada.CerradaEn || !entrada.Vence || entrada.Vence <= ahora) return null;
    const hasta = await this.usuarios.soporteHasta(sub);
    if (!hasta || hasta <= ahora || !(await this.accesos.abierta(sid, adm))) return null;
    return Object.assign(persona, { Rol: 'U' as const, Soporte: sop });
  }

  async salir(usuario: Usuario): Promise<void> {
    if (!usuario.Soporte) throw new ConflictException('No está en modo soporte');
    await this.repo.update({ Id: usuario.Soporte, CerradaEn: IsNull() }, { CerradaEn: new Date() });
    this.events.emitir(usuario.Id, 'soporte');
  }

  /** Se anota antes de hacerlo: sin registro no se hace. */
  async anotar(UsuarioId: number, PorId: number, Accion: AccionSoporte, { ip, navegador }: Origen, Vence: Date | null = null): Promise<number> {
    const fila = await this.repo
      .save(this.repo.create({ UsuarioId, PorId, Accion, Vence, CerradaEn: null, Ip: ip?.slice(0, 45) ?? null, Navegador: navegador?.slice(0, 300) ?? null }))
      .catch((e) => exigirScript(e, SCRIPT_SOPORTE));
    return fila.Id;
  }
}
