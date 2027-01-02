import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { claveMes, planDeBoletas, sueldoNeto, type AccesoUsuarioInput, type Descuento, type PlanMensualInput } from '@cf/shared';
import { exigirScript, faltaColumna, tieneDependientes } from '../common/columna';
import { Boleta } from '../boletas/entities/boleta.entity';
import { Usuario } from './entities/usuario.entity';

/* ============================================================================
   USUARIOS SERVICE
   ----------------------------------------------------------------------------
   Acceso a la tabla Usuarios. PasswordHash tiene select:false en la entidad,
   por lo que las consultas normales nunca devuelven el hash.
============================================================================ */

/** Ingreso es lo que recibe en el mes en curso: el neto de su boleta; si aun no la subio, el monto ajustado o el neto del plan. */
export type PlanMensual = {
  Sueldo: number | null;
  Descuentos: Descuento[];
  IngresoMes: number | null;
  /** Neto de la boleta de este mes */
  Boleta: number | null;
  Ingreso: number | null;
  Gasto: number | null;
  /** No fijo un plan: es el promedio de estas boletas */
  DeBoletas?: number;
};

const BASICO = { Id: true, Nombre: true, Email: true, FechaCreacion: true, Estado: true, Rol: true, Bloqueados: true } as const;
const PLAN = { Id: true, IngresoMensual: true, GastoMensual: true } as const;

const SCRIPT = '010_control_accesos.sql';

@Injectable()
export class UsuariosService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuariosRepository: Repository<Usuario>,
    @InjectRepository(Boleta)
    private readonly boletasRepository: Repository<Boleta>,
  ) {}

  /** Busca un usuario por email (incluye PasswordHash para login). */
  async findByEmail(email: string): Promise<Usuario | null> {
    const qb = this.usuariosRepository
      .createQueryBuilder('u')
      .addSelect('u.PasswordHash')
      .where('LOWER(u.Email) = LOWER(:email)', { email });
    try {
      return await qb.clone().addSelect(['u.Estado', 'u.Rol', 'u.Bloqueados']).getOne();
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return qb.getOne(); // sin 010 se ingresa como antes
    }
  }

  /** Busca por Id (sin hash). */
  async findById(id: number): Promise<Usuario | null> {
    return this.usuariosRepository.findOne({ select: BASICO, where: { Id: id } }).catch((e) => {
      if (!faltaColumna(e)) throw e;
      return this.usuariosRepository.findOneBy({ Id: id });
    });
  }

  listar(): Promise<Usuario[]> {
    return this.usuariosRepository.find({ select: BASICO, order: { Id: 'DESC' } }).catch((e) => exigirScript(e, SCRIPT));
  }

  async administradores(): Promise<number[]> {
    return (await this.usuariosRepository.find({ select: { Id: true }, where: { Rol: 'A', Estado: 'A' } })).map((u) => u.Id);
  }

  async cambiarAcceso(id: number, { Bloqueados, ...resto }: Omit<AccesoUsuarioInput, 'Password'>): Promise<boolean> {
    const r = await this.usuariosRepository.update({ Id: id }, { ...resto, ...(Bloqueados ? { Bloqueados: Bloqueados.join(',') || null } : {}) });
    return !!r.affected;
  }

  /** Solo cuentas sin informacion guardada: con datos lanza 409 y no borra nada. */
  async eliminar(Id: number): Promise<boolean> {
    const conDatos = () => new ConflictException('Esta persona ya tiene información guardada. Bloquéela: no podrá ingresar y sus datos se conservan.');
    // La base borraria las boletas junto con la cuenta, asi que se revisan antes; lo demas lo impide ella misma
    const boletas = await this.boletasRepository.countBy({ UsuarioId: Id }).catch((e) => {
      if (!faltaColumna(e)) throw e;
      return 0;
    });
    if (boletas) throw conDatos();
    try {
      return !!(await this.usuariosRepository.delete({ Id })).affected;
    } catch (e) {
      throw tieneDependientes(e) ? conDatos() : e;
    }
  }

  async cambiarClave(id: number, PasswordHash: string): Promise<void> {
    await this.usuariosRepository.update({ Id: id }, { PasswordHash });
  }

  private async netoBoleta(UsuarioId: number, Mes: string): Promise<number | null> {
    const boleta = await this.boletasRepository.findOneBy({ UsuarioId, Mes }).catch((e) => {
      if (!faltaColumna(e)) throw e;
      return null; // sin 008 no hay boletas
    });
    return boleta ? sueldoNeto(boleta.Ingresos, JSON.parse(boleta.Descuentos)) : null;
  }

  /** Quien no fijo un plan tiene el promedio de sus boletas de sueldo del ultimo año; con ninguna en seis meses ya no dice cuanto recibe. */
  private async planPorBoletas(UsuarioId: number, hoy: Date) {
    const mes = (atras: number) => claveMes(new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1));
    const boletas = await this.boletasRepository.find({ where: { UsuarioId, Mes: Between(mes(11), mes(0)) }, order: { Mes: 'DESC' } }).catch((e): Boleta[] => {
      if (!faltaColumna(e)) throw e;
      return [];
    });
    if (!boletas.length || boletas[0].Mes < mes(6)) return null;
    const plan = planDeBoletas(boletas.map((b) => ({ Ingresos: b.Ingresos, Descuentos: JSON.parse(b.Descuentos) })));
    return plan && { ...plan, DeBoletas: boletas.length };
  }

  async planMensual(id: number, hoy = new Date()): Promise<PlanMensual> {
    const where = { Id: id };
    const usuario = await this.usuariosRepository
      .findOne({ select: { ...PLAN, Descuentos: true, IngresoMes: true, MesIngreso: true }, where })
      .catch((e) => {
        if (!faltaColumna(e)) throw e;
        return this.usuariosRepository.findOne({ select: PLAN, where }); // sin 007 sigue funcionando lo basico
      });
    const leido = usuario?.IngresoMensual == null ? await this.planPorBoletas(id, hoy) : null;
    const Sueldo = leido?.Sueldo ?? usuario?.IngresoMensual ?? null;
    const Descuentos: Descuento[] = leido?.Descuentos ?? (usuario?.Descuentos ? JSON.parse(usuario.Descuentos) : []);
    const Boleta = await this.netoBoleta(id, claveMes(hoy));
    const IngresoMes = usuario?.MesIngreso === claveMes(hoy) ? usuario.IngresoMes : null;
    return {
      Sueldo,
      Descuentos,
      IngresoMes,
      Boleta,
      Ingreso: Boleta ?? IngresoMes ?? (Sueldo === null ? null : sueldoNeto(Sueldo, Descuentos)),
      Gasto: usuario?.GastoMensual ?? null,
      ...(leido ? { DeBoletas: leido.DeBoletas } : {}),
    };
  }

  async guardarPlanMensual(id: number, plan: PlanMensualInput, hoy = new Date()): Promise<void> {
    const basico = { IngresoMensual: plan.Sueldo, GastoMensual: plan.Gasto ?? null };
    try {
      await this.usuariosRepository.update({ Id: id }, {
        ...basico,
        Descuentos: plan.Descuentos.length ? JSON.stringify(plan.Descuentos) : null,
        IngresoMes: plan.IngresoMes ?? null,
        MesIngreso: plan.IngresoMes ? claveMes(hoy) : null,
      });
    } catch (e) {
      if (plan.Descuentos.length || plan.IngresoMes) exigirScript(e, '007_neto_y_tarjeta.sql');
      if (!faltaColumna(e)) throw e;
      await this.usuariosRepository.update({ Id: id }, basico);
    }
  }

  async correoActivo(id: number): Promise<boolean> {
    const usuario = await this.usuariosRepository.findOne({ select: { Id: true, CorreoAvisos: true }, where: { Id: id } });
    return !!usuario?.CorreoAvisos;
  }

  async fijarCorreo(id: number, activo: boolean): Promise<void> {
    await this.usuariosRepository.update({ Id: id }, { CorreoAvisos: activo });
  }

  /** Usuarios que activaron los avisos por correo. */
  conCorreo(): Promise<Usuario[]> {
    return this.usuariosRepository.find({ where: { CorreoAvisos: true }, order: { Id: 'ASC' } });
  }

  /**
   * Crea la cuenta: nace pendiente, salvo la primera de todas, que es la del administrador.
   * Sin el script 010 no se crea, para que nadie entre sin aprobacion.
   * FechaCreacion la completa SQL Server con su DEFAULT.
   */
  async create(data: {
    nombre: string;
    email: string;
    passwordHash: string;
  }): Promise<{ usuario: Usuario; pendiente: boolean }> {
    const hay = await this.usuariosRepository.find({ select: { Id: true, Estado: true }, take: 1 }).catch((e) => exigirScript(e, SCRIPT));
    const usuario = this.usuariosRepository.create({
      Nombre: data.nombre,
      Email: data.email,
      PasswordHash: data.passwordHash,
    });
    const guardado = await this.usuariosRepository.save(usuario);
    if (!hay.length) await this.usuariosRepository.update({ Id: guardado.Id }, { Rol: 'A', Estado: 'A' });
    return { usuario: guardado, pendiente: hay.length > 0 };
  }
}