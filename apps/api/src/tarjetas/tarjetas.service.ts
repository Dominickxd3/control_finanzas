import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { toDateInputValue, type CambioTarjetaInput, type TarjetaInput } from '@cf/shared';
import { Turnos } from '../common/turno';
import { exigirScript, faltaColumna, faltaScript, tieneDependientes } from '../common/columna';
import { EstadoTarjeta } from './entities/estado-tarjeta.entity';
import { cierresDe } from './estados-tarjeta.service';
import { TarjetaCambio } from './entities/tarjeta-cambio.entity';
import { Tarjeta } from './entities/tarjeta.entity';

/** Tarjetas y billeteras del usuario. Las columnas de 011 solo se leen si ya tiene alguna billetera. */
export async function listarTarjetas(repository: Repository<Tarjeta>, UsuarioId: number): Promise<Tarjeta[]> {
  const tarjetas = await repository.find({ where: { UsuarioId }, order: { Id: 'ASC' } });
  if (!tarjetas.some((t) => t.Tipo === 'B')) return tarjetas;
  const extras = await repository.find({ where: { UsuarioId, Tipo: 'B' }, select: { Id: true, VinculadaId: true, Fondos: true } });
  const de = new Map(extras.map((e) => [e.Id, e]));
  return tarjetas.map((t) => Object.assign(t, { VinculadaId: de.get(t.Id)?.VinculadaId ?? null, Fondos: de.get(t.Id)?.Fondos ?? null }));
}

/** Sin 011 la base rechaza el tipo B (regla) o no encuentra las columnas. */
function exigir011(e: unknown): never {
  if (faltaColumna(e) || tieneDependientes(e)) throw faltaScript('011_billeteras.sql');
  throw e;
}

/** Todas las consultas filtran por UsuarioId (aislamiento por usuario). */
@Injectable()
export class TarjetasService {
  private readonly turnos = new Turnos();

  constructor(
    @InjectRepository(Tarjeta)
    private readonly repository: Repository<Tarjeta>,
    @InjectRepository(TarjetaCambio)
    private readonly cambios: Repository<TarjetaCambio>,
    @InjectRepository(EstadoTarjeta)
    private readonly estados: Repository<EstadoTarjeta>,
  ) {}

  async listar(usuarioId: number): Promise<Tarjeta[]> {
    const tarjetas = await listarTarjetas(this.repository, usuarioId);
    if (!tarjetas.length) return tarjetas;
    const [numeros, cuentas] = [await this.lista(usuarioId, 'NumerosAnteriores'), await this.lista(usuarioId, 'Cuentas')];
    const cambios = await this.historial(tarjetas.map((t) => t.Id));
    const cierres = await cierresDe(this.estados, tarjetas.filter((t) => t.Tipo === 'C').map((t) => t.Id));
    return tarjetas.map((t) => Object.assign(t, { Cierres: cierres[t.Id] ?? [], NumerosAnteriores: numeros.get(t.Id) ?? [], Cuentas: cuentas.get(t.Id) ?? [], Cambios: cambios.filter((c) => c.TarjetaId === t.Id) }));
  }

  /** Lo que fueron antes, lo mas reciente primero. Sin 020 no hay historial. */
  private historial(ids: number[]): Promise<TarjetaCambio[]> {
    return this.cambios.find({ where: { TarjetaId: In(ids) }, order: { Id: 'DESC' } }).catch((e) => {
      if (faltaColumna(e)) return [];
      throw e;
    });
  }

  /** Una columna que puede faltar (012 o 015): sin ella todo lo demas funciona igual. */
  private async lista(UsuarioId: number, columna: 'NumerosAnteriores' | 'Cuentas') {
    const filas = await this.repository.find({ where: { UsuarioId }, select: { Id: true, [columna]: true } }).catch((e): Tarjeta[] => {
      if (faltaColumna(e)) return [];
      throw e;
    });
    return new Map(filas.map((f) => [f.Id, f[columna]]));
  }

  async cuentas(usuarioId: number, id: number, Cuentas: string[]): Promise<{ mensaje: string }> {
    const result = await this.repository
      .update({ Id: id, UsuarioId: usuarioId, Tipo: In(['C', 'D']) }, { Cuentas })
      .catch((e) => exigirScript(e, '015_cuenta_ahorros.sql'));
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Cuenta guardada' };
  }

  async numerosAnteriores(usuarioId: number, id: number, NumerosAnteriores: string[]): Promise<{ mensaje: string }> {
    const result = await this.repository
      .update({ Id: id, UsuarioId: usuarioId, Tipo: In(['C', 'D']) }, { NumerosAnteriores })
      .catch((e) => exigirScript(e, '012_numeros_anteriores.sql'));
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Números anteriores guardados' };
  }

  /** El banco la cambio por otra: es la misma fila, asi conserva sus gastos, cuotas y pagos, y guarda como era. */
  cambiar(usuarioId: number, id: number, dto: CambioTarjetaInput): Promise<{ mensaje: string }> {
    return this.turnos.hacer(String(usuarioId), () => this.cambiarUna(usuarioId, id, dto));
  }

  private async cambiarUna(usuarioId: number, id: number, { Fecha, ...nueva }: CambioTarjetaInput): Promise<{ mensaje: string }> {
    const suyas = await this.listar(usuarioId);
    const t = suyas.find((x) => x.Id === id && x.Tipo !== 'B') as (Tarjeta & { Cambios: TarjetaCambio[] }) | undefined;
    if (!t) throw new NotFoundException('Tarjeta no encontrada');
    if (t.Ultimos4 === nueva.Ultimos4 && t.Cambios[0]?.Hasta === Fecha) return { mensaje: 'Tarjeta cambiada' }; // el mismo cambio, enviado dos veces
    if (suyas.some((x) => x.Id !== id && x.Banco === t.Banco && x.Ultimos4 === nueva.Ultimos4)) throw new ConflictException(`La •• ${nueva.Ultimos4} ya está en su Wallet como otra tarjeta`);
    if (Fecha > toDateInputValue(new Date())) throw new BadRequestException('El día del cambio no puede ser futuro');
    if (t.Cambios[0] && Fecha < t.Cambios[0].Hasta) throw new BadRequestException('El día del cambio no puede ser anterior al cambio que ya anotó');
    const antes = { Alias: t.Alias, Ultimos4: t.Ultimos4!, Marca: t.Marca, LineaCredito: t.LineaCredito, DiaCorte: t.DiaCorte, DiaPago: t.DiaPago };
    // Sus estados y correos antiguos traen el numero de antes
    const NumerosAnteriores = [...new Set([...(t.NumerosAnteriores ?? []), antes.Ultimos4])].filter((n) => n !== nueva.Ultimos4).slice(-10);
    const credito = t.Tipo === 'C';
    await this.repository.manager.transaction(async (m) => {
      await m.insert(TarjetaCambio, { TarjetaId: id, ...antes, Hasta: Fecha });
      await m.update(Tarjeta, { Id: id, UsuarioId: usuarioId }, {
        Alias: nueva.Alias, Ultimos4: nueva.Ultimos4, Marca: nueva.Marca ?? null, NumerosAnteriores,
        LineaCredito: credito ? (nueva.LineaCredito ?? null) : null, DiaCorte: credito ? (nueva.DiaCorte ?? null) : null, DiaPago: credito ? (nueva.DiaPago ?? null) : null,
      });
    }).catch((e) => exigirScript(e, '020_cambios_tarjeta.sql'));
    return { mensaje: 'Tarjeta cambiada' };
  }

  /** Solo el ultimo: vuelve a ser la de antes. */
  async deshacerCambio(usuarioId: number, id: number, cambioId: number): Promise<{ mensaje: string }> {
    const t = (await this.listar(usuarioId)).find((x) => x.Id === id) as (Tarjeta & { Cambios: TarjetaCambio[] }) | undefined;
    const ultimo = t?.Cambios[0];
    if (!t || ultimo?.Id !== cambioId) throw new NotFoundException('Ese cambio ya no existe');
    const { Alias, Ultimos4, Marca, LineaCredito, DiaCorte, DiaPago } = ultimo;
    await this.repository.manager.transaction(async (m) => {
      await m.update(Tarjeta, { Id: id, UsuarioId: usuarioId }, { Alias, Ultimos4, Marca, LineaCredito, DiaCorte, DiaPago, NumerosAnteriores: (t.NumerosAnteriores ?? []).filter((n) => n !== Ultimos4) });
      await m.delete(TarjetaCambio, { Id: cambioId, TarjetaId: id });
    });
    return { mensaje: 'Cambio deshecho' };
  }

  /** Lo que no se envia queda vacio; solo el credito tiene linea y fechas, y una billetera no tiene numero ni marca. */
  private datos({ VinculadaId: _v, Fondos: _f, ...dto }: TarjetaInput) {
    const credito = dto.Tipo === 'C';
    const billetera = dto.Tipo === 'B';
    return {
      ...dto,
      Ultimos4: billetera ? null : dto.Ultimos4,
      Marca: billetera ? null : (dto.Marca ?? null),
      LineaCredito: credito ? (dto.LineaCredito ?? null) : null,
      DiaCorte: credito ? (dto.DiaCorte ?? null) : null,
      DiaPago: credito ? (dto.DiaPago ?? null) : null,
    };
  }

  /** De donde sale el dinero de la billetera: una cuenta de debito suya que no use otra billetera. La que ya tenia vinculada se respeta. */
  private async origen(usuarioId: number, { VinculadaId, Fondos }: TarjetaInput, billetera?: number) {
    if (VinculadaId && !(billetera && (await this.repository.existsBy({ Id: billetera, UsuarioId: usuarioId, VinculadaId })))) {
      if (!(await this.repository.existsBy({ Id: VinculadaId, UsuarioId: usuarioId, Tipo: 'D' }))) throw new NotFoundException('Elija una tarjeta de débito suya');
      if (await this.repository.existsBy({ UsuarioId: usuarioId, Tipo: 'B', VinculadaId })) throw new ConflictException('Esa tarjeta ya está en uso con otra billetera');
    }
    return { VinculadaId: VinculadaId ?? null, Fondos: Fondos ?? null };
  }

  async crear(usuarioId: number, dto: TarjetaInput): Promise<Tarjeta> {
    const nueva = this.repository.create({ ...this.datos(dto), UsuarioId: usuarioId });
    if (dto.Tipo !== 'B') return this.repository.save(nueva);
    const origen = await this.origen(usuarioId, dto);
    return this.repository.manager
      .transaction(async (m) => {
        const guardada = await m.save(Tarjeta, nueva);
        await m.update(Tarjeta, { Id: guardada.Id, UsuarioId: usuarioId }, origen);
        return Object.assign(guardada, origen);
      })
      .catch(exigir011);
  }

  /** Reemplaza todos los datos de la tarjeta. */
  async actualizar(usuarioId: number, id: number, dto: TarjetaInput): Promise<{ mensaje: string }> {
    const result = dto.Tipo === 'B'
      ? await this.repository.update({ Id: id, UsuarioId: usuarioId, Tipo: 'B' }, { ...this.datos(dto), ...(await this.origen(usuarioId, dto, id)) }).catch(exigir011)
      : await this.repository.update({ Id: id, UsuarioId: usuarioId }, this.datos(dto));
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Tarjeta actualizada' };
  }

  /** Suma a una billetera con saldo anotado. Lo hace la base: dos recargas seguidas no se pisan. */
  async recargar(usuarioId: number, id: number, monto: number): Promise<{ mensaje: string }> {
    const result = await this.repository.increment({ Id: id, UsuarioId: usuarioId, Tipo: 'B', Fondos: Not(IsNull()) }, 'Fondos', monto).catch(exigir011);
    if (!result.affected) throw new ConflictException('Primero anote el saldo de esta billetera');
    return { mensaje: 'Saldo agregado' };
  }

  /** Las billeteras que dependian de la tarjeta se conservan, ya sin vinculo. */
  async eliminar(usuarioId: number, id: number): Promise<{ mensaje: string }> {
    await this.repository.update({ UsuarioId: usuarioId, VinculadaId: id }, { VinculadaId: null }).catch((e) => {
      if (!faltaColumna(e)) throw e; // sin 011 no hay billeteras
    });
    const result = await this.repository.delete({ Id: id, UsuarioId: usuarioId });
    if (!result.affected) throw new NotFoundException('Tarjeta no encontrada');
    return { mensaje: 'Tarjeta eliminada' };
  }
}
