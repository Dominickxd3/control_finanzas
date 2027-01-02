import { randomBytes } from 'node:crypto';
import { Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { simpleParser } from 'mailparser';
import { Between, IsNull, Like, Not, Repository } from 'typeorm';
import { billeteraYape, coincidencias, conOtroMedio, cuotaDeCompra, esOtroEnvio, mismoPago, leerAvisoBcp, leerAvisoYape, sugerirCategoria, tarjetaDeCuenta, tarjetaDeNumero, toDateInputValue, YAPE, type PagoAnotado, type PagoTarjetaInput } from '@cf/shared';
import { CategoriasService } from '../categorias/categorias.service';
import { exigirScript, faltaColumna, faltaScript, NO_DISPONIBLE } from '../common/columna';
import { diaLocal } from '../common/fecha';
import { Turnos } from '../common/turno';
import { EventsService } from '../events/events.service';
import { TarjetasService } from '../tarjetas/tarjetas.service';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { MovimientoCorreo } from './entities/movimiento-correo.entity';
import { LectorService } from './lector.service';
import { aMensaje, enlaceDeReenvio, enviadoPor, direccionDe, duenoDe, firmadoPor, type Mensaje } from './mensaje';

/* ============================================================================
   AVISOS DEL BANCO POR CORREO
   ----------------------------------------------------------------------------
   Lee el buzon de la app apenas entra un correo, y cada 3 minutos por si la
   conexion que avisa se cayo. Cada usuario reenvia ahi sus avisos a
   una direccion propia: esa direccion decide de quien es el movimiento.
   Una compra crea su gasto; lo demas solo relaciona pagos y Wardadito.
============================================================================ */

const CADA = 3 * 60_000;
const UN_DIA = 86_400_000;
/** Quien firma el correo decide como se lee */
const REMITENTES = { 'notificacionesbcp.com.pe': leerAvisoBcp, 'yape.pe': leerAvisoYape };
const lectorDe = (m: Mensaje) => Object.entries(REMITENTES).find(([dominio]) => firmadoPor(m.autenticacion, dominio))?.[1];
/** La app lleva las cuentas desde aqui, igual que el filtro de meses */
const DESDE = '2025-01-01';
const TIPOS = { saca: 'S', guarda: 'G', tarjeta: 'T', consumo: 'C', envio: 'C' } as const;
const CON_HORA = { Id: true, UsuarioId: true, Tipo: true, Fecha: true, Hora: true, Monto: true, Cuenta: true, Tarjeta: true, Detalle: true, TransaccionId: true } as const;
const SIN_HORA = { ...CON_HORA, MensajeId: true, Hora: false } as const;
/** Los pagos que anota la persona van en la misma tabla que los del banco. Un correo nunca empieza asi: su clave es un SHA-256 */
const MANUAL = 'manual-';
const SCRIPT = '016_movimientos_correo.sql';
const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Correos antiguos que la persona reenvio adjuntos, y que salio de compararlos con lo que ya tenia */
type Anteriores = { Nuevos: number; Repetidos: number; Gastos: number; YaRegistrados: number; SinComprobar: number; Error: string | null };
type Propio = { anteriores: Anteriores | null; porContar: boolean; enlace: { valor: string; fecha: number } | null; sinLeer: Map<string, { Asunto: string; Fecha: string }> };

@Injectable()
export class BuzonService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Buzon');
  private readonly relojes: NodeJS.Timeout[] = [];
  private readonly vistos = new Set<string>();
  /** Por usuario: lo que se muestra pero no hace falta guardar. Se vuelve a armar al releer el buzon */
  private readonly propios = new Map<number, Propio>();
  private readonly turnos = new Turnos();
  private enCurso: Promise<void> | null = null;
  private otraVez = false;
  /** Horas leidas que aun no se guardan, por correo. Esperan si falta 018_hora.sql */
  private readonly horas = new Map<string, { UsuarioId: number; Hora: string }>();
  private porCopiar = false;
  private apagar = () => {};
  private ultima: Date | null = null;
  private error: string | null = null;

  constructor(
    @InjectRepository(MovimientoCorreo) private readonly movimientos: Repository<MovimientoCorreo>,
    private readonly lector: LectorService,
    private readonly tarjetas: TarjetasService,
    private readonly categorias: CategoriasService,
    private readonly events: EventsService,
    private readonly config: ConfigService,
    private readonly usuarios: UsuariosService,
  ) {}

  onApplicationBootstrap() {
    if (!this.lector.buzon) return this.log.log('Buzon sin configurar (BUZON_* en .env): no se leeran avisos del banco');
    const leer = () => void this.leer();
    this.apagar = this.lector.vigilar(() => this.alLlegar());
    this.relojes.push(setTimeout(leer, 10_000).unref(), setInterval(leer, CADA).unref());
  }

  onApplicationShutdown() {
    this.relojes.forEach((r) => clearTimeout(r));
    this.apagar();
  }

  /** Lo que entra durante una lectura puede no estar en ella: se lee otra vez al terminar. */
  private alLlegar() {
    if (!this.enCurso) return void this.leer();
    if (this.otraVez) return;
    this.otraVez = true;
    void this.enCurso.then(() => { this.otraVez = false; return this.leer(); });
  }

  private get secreto() {
    return this.config.getOrThrow<string>('JWT_SECRET');
  }

  async estado(UsuarioId: number) {
    const buzon = this.lector.buzon;
    const propio = this.propios.get(UsuarioId);
    let error = this.error;
    const suyos = { where: { UsuarioId }, order: { Fecha: 'ASC', Id: 'ASC' } } as const;
    const todos = await this.movimientos.find({ ...suyos, select: { ...CON_HORA, MensajeId: true } }).catch((e) => {
      if (!faltaColumna(e)) throw e;
      return this.movimientos.find({ ...suyos, select: SIN_HORA }); // sin 018 va sin la hora
    }).catch((e): MovimientoCorreo[] => {
      if (!faltaColumna(e)) throw e;
      error = faltaScript(SCRIPT).message;
      return []; // el Wallet funciona igual sin esta tabla
    });
    return {
      Disponible: !!buzon, Direccion: buzon ? direccionDe(UsuarioId, buzon, this.secreto) : null,
      Enlace: propio?.enlace && Date.now() - propio.enlace.fecha < UN_DIA ? propio.enlace.valor : null,
      UltimaLectura: this.ultima?.toISOString() ?? null, Error: error,
      SinLeer: [...(propio?.sinLeer.values() ?? [])].slice(-10),
      Anteriores: propio?.anteriores ?? null,
      Movimientos: todos.filter((m) => !m.MensajeId.startsWith(MANUAL)).map(({ MensajeId: _, ...m }) => m),
      Pagos: todos.filter((m) => m.MensajeId.startsWith(MANUAL)).map(({ Id, Fecha, Monto, Detalle }): PagoAnotado => {
        const [cuenta, tarjeta, otro] = (Detalle ?? '').split('>').map(Number);
        return { Id, Fecha, Monto, CuentaId: cuenta || null, TarjetaId: tarjeta, ...(otro ? { Otro: true } : {}) };
      }),
    };
  }

  /** Si ya hay uno igual, anotado o avisado por el banco, no lo repite: lo dice, y solo con `Otro` se anota. Vale para la web y el bot. */
  anotarPago(UsuarioId: number, dto: PagoTarjetaInput): Promise<{ mensaje: string; Id?: number; Repetido?: { Fecha: string; DelBanco: boolean } }> {
    return this.turnos.hacer(String(UsuarioId), () => this.anotarUno(UsuarioId, dto));
  }

  private async anotarUno(UsuarioId: number, { TarjetaId, CuentaId, Fecha, Monto, Otro }: PagoTarjetaInput): Promise<{ mensaje: string; Id?: number; Repetido?: { Fecha: string; DelBanco: boolean } }> {
    const suyas = await this.tarjetas.listar(UsuarioId);
    if (!suyas.some((t) => t.Id === TarjetaId && t.Tipo === 'C')) throw new NotFoundException('Tarjeta no encontrada');
    if (CuentaId && !suyas.some((t) => t.Id === CuentaId && t.Tipo === 'D')) throw new NotFoundException('Cuenta no encontrada');
    if (!Otro) {
      const { Pagos, Movimientos } = await this.estado(UsuarioId);
      const delBanco = Movimientos.find((m) => m.Tipo === 'T' && m.Cuenta && m.Tarjeta && tarjetaDeNumero(m.Tarjeta, suyas)?.Id === TarjetaId && mismoPago(m, { Fecha, Monto }));
      const previo = delBanco ?? Pagos.find((p) => p.TarjetaId === TarjetaId && mismoPago(p, { Fecha, Monto }));
      if (previo) return { mensaje: 'Ese pago ya estaba anotado', Repetido: { Fecha: previo.Fecha, DelBanco: !!delBanco } };
    }
    const MensajeId = (MANUAL + randomBytes(32).toString('hex')).slice(0, 64);
    const nuevo = await this.movimientos.insert({ UsuarioId, MensajeId, Tipo: 'T', Fecha, Monto, Detalle: `${CuentaId ?? 0}>${TarjetaId}${Otro ? '>1' : ''}` }).catch((e) => {
      return exigirScript(e, SCRIPT);
    });
    this.events.emitir(UsuarioId, 'buzon');
    return { mensaje: 'Pago anotado', Id: nuevo?.identifiers?.[0]?.Id as number | undefined };
  }

  /** Solo los anotados a mano: lo que dijo el banco no se borra desde aqui */
  async quitarPago(UsuarioId: number, Id: number): Promise<{ mensaje: string }> {
    const { affected } = await this.movimientos.delete({ Id, UsuarioId, MensajeId: Like(`${MANUAL}%`) });
    if (!affected) throw new NotFoundException('Pago no encontrado');
    this.events.emitir(UsuarioId, 'buzon');
    return { mensaje: 'Pago quitado' };
  }

  async leerAhora(usuarioId: number) {
    if (!this.lector.buzon) throw new ServiceUnavailableException(NO_DISPONIBLE);
    await this.leer();
    return this.estado(usuarioId);
  }

  /** Si ya hay una lectura en marcha, espera esa. */
  leer(): Promise<void> {
    return (this.enCurso ??= this.lector.recorrer(this.vistos, (m) => this.anotar(m), (m) => this.deSuDueno(m)).then(() => this.registrarCompras()).then(() => this.guardarHoras()).then(
      () => { this.error = null; this.ultima = new Date(); },
      (e: unknown) => {
        // El detalle queda en el servidor: puede nombrar el buzon
        this.log.error(`No se pudo leer el buzon: ${mensaje(e)}`);
        this.error = faltaColumna(e) ? faltaScript(SCRIPT).message : 'No se pudo leer el correo de la app. Se intentará otra vez.';
      },
    ).finally(() => { this.enCurso = null; }));
  }

  private async anotar(m: Mensaje): Promise<void> {
    const porCodigo = duenoDe(m.destinos, this.lector.buzon, this.secreto);
    // Sin su codigo solo se atiende lo que la propia persona reenvia adjunto
    const UsuarioId = porCodigo ?? (m.adjuntos.length ? ((await this.quienEnvia(m))?.Id ?? null) : null);
    if (!UsuarioId) return;
    const propio = this.propios.get(UsuarioId) ?? { anteriores: null, porContar: false, enlace: null, sinLeer: new Map() };
    this.propios.set(UsuarioId, propio);
    const enlace = enlaceDeReenvio(m);
    if (enlace) {
      if (m.fecha.getTime() >= (propio.enlace?.fecha ?? 0)) propio.enlace = { valor: enlace, fecha: m.fecha.getTime() };
      return this.events.emitir(UsuarioId, 'buzon');
    }
    const leer = lectorDe(m);
    if (m.adjuntos.length && !leer) return this.anotarAnteriores(UsuarioId, propio, m);
    if (!leer) return this.log.warn(`Usuario ${UsuarioId}: se omitio un correo que no se pudo comprobar que sea del banco`);

    propio.enlace = null; // ya llegan avisos: el reenvio esta confirmado
    await this.guardar(UsuarioId, propio, m, leer);
  }

  /** true si es un aviso que no estaba */
  private async guardar(UsuarioId: number, propio: Propio, m: Mensaje, leer: typeof leerAvisoBcp): Promise<boolean | null> {
    const aviso = leer(m.texto);
    if (!aviso) {
      if (!/S\/\s*\d/.test(m.texto)) return null; // cambio de clave, bienvenida...: no es un movimiento
      propio.sinLeer.set(m.id, { Asunto: m.asunto.slice(0, 120), Fecha: m.fecha.toISOString() });
      return null;
    }
    if (aviso.Fecha < DESDE) return null;
    const { tipo, Hora, ...datos } = aviso;
    if (Hora) this.horas.set(`${UsuarioId}|${m.id}`, { UsuarioId, Hora });
    if (await this.movimientos.existsBy({ UsuarioId, MensajeId: m.id })) return false;
    await this.movimientos.insert({ UsuarioId, MensajeId: m.id, Tipo: TIPOS[tipo], ...datos, Detalle: datos.Detalle?.slice(0, 100) ?? null });
    this.events.emitir(UsuarioId, 'buzon');
    return true;
  }

  private async deSuDueno(m: Mensaje): Promise<boolean> {
    const id = duenoDe(m.destinos, this.lector.buzon, this.secreto);
    const usuario = id ? await this.usuarios.findById(id) : await this.quienEnvia(m);
    return !!usuario && enviadoPor(m, usuario.Email);
  }

  /** Gmail completa la direccion corta, sin el codigo: el dueño es entonces quien lo mando desde el correo de su cuenta, con la firma comprobada. */
  private async quienEnvia(m: Mensaje) {
    if (!m.remitente || !enviadoPor(m, m.remitente) || /\+cf\d/.test(m.destinos)) return null;
    const usuario = await this.usuarios.findByEmail(m.remitente);
    return usuario && (usuario.Estado ?? 'A') === 'A' ? usuario : null;
  }

  /**
   * Correos antiguos reenviados como adjuntos. Un adjunto se puede fabricar: solo se aceptan si los manda la propia persona
   * desde su correo, y cada uno debe conservar la comprobacion que hizo su servidor al recibirlo del banco.
   */
  private async anotarAnteriores(UsuarioId: number, propio: Propio, m: Mensaje): Promise<void> {
    // Al reiniciar se releen los de los ultimos dias: el resumen es solo de lo reciente
    const reciente = Date.now() - m.fecha.getTime() < UN_DIA;
    const r = propio.anteriores ?? { Nuevos: 0, Repetidos: 0, Gastos: 0, YaRegistrados: 0, SinComprobar: 0, Error: null };
    if (reciente) propio.anteriores = r;
    if (!(await this.deSuDueno(m))) {
      r.Error = 'Llegaron correos adjuntos de otra dirección. Reenvíelos desde el correo con el que entra a la app.';
      return;
    }
    r.Error = null;
    for (const adjunto of m.adjuntos) {
      const suyo = aMensaje(await simpleParser(adjunto));
      const leer = lectorDe(suyo);
      if (!leer) { r.SinComprobar++; continue; }
      const nuevo = await this.guardar(UsuarioId, propio, suyo, leer);
      if (nuevo) { r.Nuevos++; propio.porContar = true; } else if (nuevo === false) r.Repetidos++;
    }
    this.events.emitir(UsuarioId, 'buzon');
  }

  /** Anota la hora de cada aviso y la pasa a su gasto si es del mismo dia, tambien en los registrados antes. */
  private async guardarHoras(): Promise<void> {
    if (!this.horas.size && !this.porCopiar) return;
    try {
      for (const [clave, { UsuarioId, Hora }] of this.horas) {
        await this.movimientos.update({ UsuarioId, MensajeId: clave.slice(clave.indexOf('|') + 1), Hora: IsNull() }, { Hora });
        this.horas.delete(clave);
        this.porCopiar = true;
      }
      const usuarios = new Set<number>();
      for (const { UsuarioId, TransaccionId, Fecha, Hora } of await this.movimientos.find({ where: { TransaccionId: Not(IsNull()), Hora: Not(IsNull()) }, select: CON_HORA })) {
        const { affected } = await this.movimientos.manager.update(Transaccion, { Id: TransaccionId!, UsuarioId, Fecha: diaLocal(Fecha), Hora: IsNull() }, { Hora });
        if (affected) usuarios.add(UsuarioId);
      }
      this.porCopiar = false;
      for (const id of usuarios) this.events.emitir(id, 'transacciones');
    } catch (e) {
      if (!faltaColumna(e)) throw e; // falta 018: se intenta en la siguiente lectura
    }
  }

  /** Crea el gasto de cada compra, Yapeo o pago con QR leido. El que es de una tarjeta que no esta en la app espera a que se agregue. */
  private async registrarCompras(): Promise<void> {
    const pendientes = await this.movimientos.find({ where: { Tipo: 'C', TransaccionId: IsNull() }, order: { Fecha: 'ASC', Id: 'ASC' } });
    for (const UsuarioId of new Set(pendientes.map((p) => p.UsuarioId))) {
      const tarjetas = await this.tarjetas.listar(UsuarioId);
      const suyas = pendientes.flatMap((p) => {
        const tarjeta = p.UsuarioId !== UsuarioId ? undefined : p.Tarjeta === YAPE ? billeteraYape(tarjetas) : p.Tarjeta ? tarjetaDeNumero(p.Tarjeta, tarjetas) : p.Cuenta ? tarjetaDeCuenta(p.Cuenta, tarjetas) : undefined;
        return tarjeta ? [{ p, TarjetaId: tarjeta.Id }] : [];
      });
      if (!suyas.length) continue;
      const categorias = await this.categorias.listar();
      const hoy = new Date();
      const [anio, mes] = suyas[0].p.Fecha.split('-').map(Number); // la mas antigua
      const desde = new Date(Math.min(new Date(hoy.getFullYear() - 1, hoy.getMonth(), 1).getTime(), new Date(anio, mes - 2, 1).getTime()));
      const anteriores = await this.movimientos.manager.find(Transaccion, {
        where: { UsuarioId, Fecha: Between(desde, new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 23, 59, 59)) }, relations: { categoria: true },
        select: { Id: true, Monto: true, Descripcion: true, Fecha: true, TarjetaId: true, categoria: { Id: true, Nombre: true, Tipo: true } }, // la tarjeta no viene si no se pide
      });
      const historial = anteriores.map((t) => ({ Id: t.Id, Monto: t.Monto, Descripcion: t.Descripcion, TarjetaId: t.TarjetaId, categoria: t.categoria, Fecha: toDateInputValue(t.Fecha) }));
      const conCorreo = new Set((await this.movimientos.find({ where: { UsuarioId, TransaccionId: Not(IsNull()) } })).map((m) => m.TransaccionId));
      // Pudo anotarlo a mano o venir en un estado de cuenta. Lo que ya es de otro correo es otra compra.
      // Se comparan todas juntas: asi cada una encuentra primero la suya, la del mismo dia
      const consumos = suyas.map(({ p }) => ({ Fecha: p.Fecha, Descripcion: p.Detalle ?? 'Compra con tarjeta', Monto: p.Monto, Moneda: 'PEN' as const, tipo: 'compra' as const, cuota: null }));
      const libres = historial.filter((h) => !conCorreo.has(h.Id));
      // Una compra con la tarjeta no es un Yapeo del mismo monto
      const otroMedio = (i: number, h: (typeof historial)[number]) => conOtroMedio(consumos[i].Descripcion, suyas[i].TarjetaId, h, tarjetas);
      const previas = coincidencias(consumos, libres, otroMedio);
      const esEnvio = suyas.map(({ p }) => !!p.Cuenta || p.Tarjeta === YAPE);
      for (const [i, h] of previas) if (esEnvio[i] && esOtroEnvio(consumos[i], h)) previas.delete(i);
      const tomadas = new Set([...previas.values()].map((h) => h.Id));
      // Al que se solto le puede tocar uno que otro habia tomado
      for (const i of suyas.keys()) {
        if (!esEnvio[i] || previas.has(i)) continue;
        const suyo = coincidencias([consumos[i]], libres.filter((h) => !tomadas.has(h.Id) && !esOtroEnvio(consumos[i], h)), (_, h) => otroMedio(i, h)).get(0);
        if (suyo) { previas.set(i, suyo); tomadas.add(suyo.Id); }
      }
      const propio = this.propios.get(UsuarioId);
      const cuenta = propio?.porContar ? propio.anteriores : null;
      if (propio) propio.porContar = false;
      for (const [i, { p, TarjetaId }] of suyas.entries()) {
        const { Descripcion } = consumos[i];
        const previa = previas.get(i) ?? cuotaDeCompra(consumos[i], libres.filter((h) => !tomadas.has(h.Id)));
        if (previa) tomadas.add(previa.Id);
        const categoria = sugerirCategoria(Descripcion, categorias, historial);
        if (!previa && !categoria) throw new Error('No hay una categoria de gasto para la compra');
        // El gasto y su enlace van juntos: si algo falla, no queda uno sin el otro
        const id = previa?.Id ?? await this.movimientos.manager.transaction(async (m) => {
          const gasto = await m.save(Transaccion, m.create(Transaccion, { UsuarioId, CategoriaId: categoria!.Id, Monto: p.Monto, Fecha: diaLocal(p.Fecha), Descripcion }));
          await m.update(Transaccion, { Id: gasto.Id, UsuarioId }, { TarjetaId });
          await m.update(MovimientoCorreo, { Id: p.Id }, { TransaccionId: gasto.Id });
          return gasto.Id;
        });
        if (previa) await this.movimientos.update({ Id: p.Id }, { TransaccionId: id });
        this.porCopiar = true; // su hora ya puede estar en el aviso
        if (cuenta) cuenta[previa ? 'YaRegistrados' : 'Gastos']++;
      }
      this.events.emitir(UsuarioId, 'transacciones');
      this.events.emitir(UsuarioId, 'buzon');
    }
  }
}
