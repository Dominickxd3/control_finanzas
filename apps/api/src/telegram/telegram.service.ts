import { randomBytes, randomInt } from 'node:crypto';
import { HttpException, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { armarReporte, calcularAvisos, categoriaDeMotivo, clavePago, conBilleteras, conOtroMedio, esPagoTarjeta, formatDate, formatHora, formatMoney, limiteGasto, MAX_MOTIVO, nombreTarjeta, pagoTarjetaSchema, parseDate, periodoAnterior, plano, porPagar, proximoDia, internosDelBuzon, pagosPorVencimiento, separarPropios, sugerirCategoria, toDateInputValue, transaccionParcialSchema, transaccionSchema, variacion } from '@cf/shared';
import { AvisoEnviado } from '../avisos/entities/aviso-enviado.entity';
import { BuzonService } from '../buzon/buzon.service';
import type { Categoria } from '../categorias/entities/categoria.entity';
import { crearPdf } from '@cf/shared/pdf';
import { CategoriasService } from '../categorias/categorias.service';
import { exigirScript, faltaColumna, faltaScript } from '../common/columna';
import { EventsService } from '../events/events.service';
import type { Tarjeta } from '../tarjetas/entities/tarjeta.entity';
import { EstadosTarjetaService } from '../tarjetas/estados-tarjeta.service';
import { TarjetasService } from '../tarjetas/tarjetas.service';
import type { Transaccion } from '../transacciones/entities/transaccion.entity';
import { TransaccionesService } from '../transacciones/transacciones.service';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { TelegramChat } from './entities/telegram-chat.entity';
import { cicloDe, enPeriodo, leerAnotacion, leerFecha, leerPago, leerPeriodo, medioEscrito, periodoDe, separar, temaDe, type Ciclo, type PagoDicho, type Periodo } from './mensajes';
import { IMAGENES } from './imagenes';
import { ErrorTelegram, TelegramApi, type Actualizacion, type Boton } from './telegram.api';

/* ============================================================================
   BOT DE TELEGRAM
   ----------------------------------------------------------------------------
   Un solo bot para todos. Cada usuario conecta su chat con un enlace de un solo
   uso que pide desde su perfil: ese chat solo ve y registra lo de su cuenta.
   La API pregunta por mensajes nuevos; no hace falta publicar nada en internet.
============================================================================ */

const SCRIPT = '019_telegram.sql';
const HORA = 60 * 60_000;
const REINTENTO = 1500;
const VALIDEZ = 10 * 60_000;
const ESPERA_MAX = 5 * 60_000;
const ULTIMOS = 10;
/** Lo que se nombra de cada lista del reporte: el resto va en el PDF */
const GRUPOS = 5;
const MAX_JUNTOS = 20;
/** Lo que el bot pregunto y aun no le responden; F fecha, M monto, D descripcion */
type Espera = { desde: number } & ({ que: 'medio' | 'M' | 'D' | 'F'; Id: number } | { que: 'detalle'; texto: string } | { que: 'monto'; ingreso: boolean; motivo?: string } | { que: 'pago'; pago: Pago } | { que: 'igual'; duda: number; Id: number });
/** Algo por anotar que quiza ya estaba: espera a que la persona diga si es el mismo */
type Duda = { chat: number; texto: string; desde: number; elegida?: Categoria };
type Opciones = { /** Vino con otros en el mismo mensaje, asi que se dice de cual se habla */ varios?: boolean; elegida?: Categoria; /** Ya dijo que es otro */ nuevo?: boolean; mensaje?: number };
/** Lo que ya se sabe del pago de una tarjeta; CuentaId null: otra cuenta o efectivo */
type Pago = Omit<PagoDicho, 'CuentaId'> & { CuentaId?: number | null };
type Cambio = { Monto?: number; Fecha?: string; Descripcion?: string; TarjetaId?: number | null; CategoriaId?: number };
const enFilas = (botones: Boton[], n = 2) => botones.reduce<Boton[][]>((f, b, i) => (i % n ? (f.at(-1)!.push(b), f) : [...f, [b]]), []);
/** Lo que la persona tarda en contestar una pregunta del bot; el chat en si no vence nunca */
const PACIENCIA = 12 * 60 * 60_000;
const TECLADO = {
  keyboard: [[{ text: '➕ Anotar gasto' }, { text: '💰 Anotar ingreso' }], [{ text: '📊 Ver mis gastos' }, { text: '💳 Mis tarjetas' }], [{ text: '✅ Pagué mi tarjeta' }], [{ text: '✏️ Corregir' }, { text: '🗑 Eliminar' }]],
  resize_keyboard: true, is_persistent: true, input_field_placeholder: 'gasté 15 en almuerzo',
};
/** El boton Menu de Telegram */
const COMANDOS = [['gasto', 'Anotar un gasto'], ['ingreso', 'Anotar un ingreso'], ['gastos', 'Ver mis gastos'], ['tarjetas', 'Ver mis tarjetas'], ['ultimos', 'Ver lo último que anoté'], ['editar', 'Corregir algo'], ['eliminar', 'Eliminar algo'], ['ayuda', 'Cómo hablarme']];
const PRESENTACION = [
  '👋 ¡Hola! Soy su asistente de FinanzasDon.', '',
  '✍️ Anoto sus gastos: «gasté 15 en almuerzo»',
  '💳 Anoto los pagos de sus tarjetas y le aviso antes de que venzan',
  '📊 Le doy su reporte, escrito o en PDF', '',
  'Para empezar, conécteme desde la app: Mi perfil, Conexiones, Telegram.',
].join('\n');
const SOY = [
  'Soy su asistente de <b>FinanzasDon</b> 🤖 y le ayudo con su dinero:', '',
  '✍️ <b>Anoto sus gastos</b>', 'gasté 15 en almuerzo', '',
  '💳 <b>Anoto los pagos de sus tarjetas</b>', 'pagué 200 de la Gold', '',
  '📊 <b>Le digo en qué se va su dinero</b>', 'reporte de este mes en PDF', '',
  '⏰ <b>Le aviso</b> antes de que venza una tarjeta y si pasa su límite.', '',
  'Escríbame así, o use los botones de abajo 👇',
].join('\n');
const SALUDO = '¿Qué anotamos hoy? Escríbame, por ejemplo, <b>gasté 15 en almuerzo</b>, o use los botones 👇';
const AYUDA = [
  '<b>Así puede hablarme</b>', '',
  '➕ <b>Si gastó</b>', 'gasté 15 en almuerzo', 'ayer pagué 8 de taxi con yape', '',
  '✅ <b>Si pagó una tarjeta</b>', 'pagué 200 de la Gold', '',
  '💰 <b>Si recibió dinero</b>', 'recibí 200 de una venta', '',
  '📊 <b>Si quiere saber cuánto va</b>', '¿cuánto gasté hoy?', '¿cuánto gasté en taxi este mes?', '¿cuánto me queda?', 'reporte de Yape en PDF', '',
  '✏️ <b>Si se equivocó</b>', 'era 18', 'era ayer', '',
  'También puede usar los botones de abajo. Para desconectar este chat: /desconectar',
].join('\n');
const MISMO_PAGO = '👍 Es el mismo: no lo repetí. Ya se descuenta de su tarjeta.';
const PERIODOS = [['Hoy', 'hoy'], ['Esta semana', 'esta semana'], ['Este mes', 'este mes'], ['Mes pasado', 'mes pasado']];
const VER = { reply_markup: { inline_keyboard: enFilas(PERIODOS.map(([text], n) => ({ text, callback_data: `r:${n}` }))) } };
/** Los mensajes llevan negritas en HTML: lo que escribio la persona va siempre escapado */
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nombrePila = (u: Usuario | null) => esc(u?.Nombre.trim().split(' ')[0] ?? '');
/** "BCP Dorada •• 2222": por chat se reconoce mejor con su alias */
const nombreDe = (t: Pick<Tarjeta, 'Banco' | 'Alias' | 'Ultimos4'>) => `${plano(t.Alias).includes(plano(t.Banco)) ? t.Alias : `${t.Banco} ${t.Alias}`}${t.Ultimos4 ? ` •• ${t.Ultimos4}` : ''}`;
/** El color con que se ve cada tarjeta en el Wallet: los botones de Telegram no aceptan imagenes propias */
const COLORES: [RegExp, string][] = [
  [/\b(?:GOLD|ORO|DORADA)\b/, '🟡'], [/\b(?:PLATINUM|PLATINO|SILVER|PLATA)\b/, '⚪'], [/\b(?:BLACK|NEGRA|SIGNATURE|INFINITE|IO)\b/, '⚫'], [/\bCLASICA\b/, '🟠'],
  [/YAPE|RIPLEY/, '🟣'], [/INTERBANK|FALABELLA|MIBANCO|\bBIM\b/, '🟢'], [/SCOTIA|NACION/, '🔴'], [/PICHINCHA/, '🟡'], [/BCP|BBVA|CONTINENTAL|BANBIF|CREDITO|\bSIP\b|PLIN/, '🔵'],
];
export const iconoDe = (t: Pick<Tarjeta, 'Banco' | 'Alias' | 'Tipo'>) => {
  const buscar = (texto: string) => COLORES.find(([patron]) => patron.test(plano(texto)))?.[1];
  return `${t.Tipo === 'B' ? '📱' : '💳'}${(t.Tipo === 'B' ? buscar(t.Banco) : buscar(t.Alias) ?? buscar(t.Banco)) ?? ''}`;
};
const conIcono = (t: Tarjeta) => `${iconoDe(t)} ${nombreDe(t)}`;
/** El reporte nombra las tarjetas como la web; en el chat llevan su alias */
const diaAntes = (f: string) => { const d = parseDate(f); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1); };
const diaDespues = (f: string) => { const d = parseDate(f); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); };
const conAlias = (nombre: string, tarjetas: Tarjeta[]) => { const t = tarjetas.find((x) => nombreTarjeta(x) === nombre); return t ? conIcono(t) : nombre; };
/** De anoche, hace pocas horas: pasada la medianoche, «gasté 20 en taxi» puede ser el que el banco aviso con fecha de ayer */
const haceRato = (t: { Fecha: string; Hora?: string | null }, cuando: Date) => {
  const horas = t.Hora ? (+cuando - +new Date(`${t.Fecha}T${t.Hora}:00`)) / HORA : -1;
  return horas >= 0 && horas <= 6;
};
const TIPOS = { C: 'Crédito', D: 'Débito', B: 'Billetera' };
const MANTENIMIENTO = '🛠️ <b>Estamos en mantenimiento</b>\n\nPor ahora no puedo anotar nada, tampoco lo que acaba de escribir. Vuelva a enviármelo en unos minutos, por favor.';
const chatDe = (a: Actualizacion) => a.message?.chat ?? a.edited_message?.chat ?? a.callback_query?.message?.chat;
const pausa = (ms: number) => new Promise<void>((r) => void setTimeout(r, ms).unref());

@Injectable()
export class TelegramService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Telegram');
  /** Codigos pedidos y aun sin usar: de quien son y hasta cuando valen */
  private readonly codigos = new Map<string, { UsuarioId: number; hasta: number }>();
  /** Por chat. Si la app se reinicia se olvidan, y solo hay que volver a pedirlo */
  private readonly esperas = new Map<number, Espera>();
  private readonly ultimo = new Map<number, number>();
  /** El ultimo pago de tarjeta, si fue lo ultimo que anoto: «era 18» no debe cambiar un gasto anterior */
  private readonly ultimoPago = new Map<number, number>();
  private readonly dudas = new Map<number, Duda>();
  private readonly relojes: NodeJS.Timeout[] = [];
  private readonly corte = new AbortController();
  /** Encendido en el equipo de desarrollo para probarlo: solo atiende al administrador */
  private local = false;
  private bot: string | null = null;
  private error: string | null = null;

  constructor(
    @InjectRepository(TelegramChat) private readonly chats: Repository<TelegramChat>,
    private readonly api: TelegramApi,
    private readonly usuarios: UsuariosService,
    private readonly transacciones: TransaccionesService,
    private readonly categorias: CategoriasService,
    private readonly tarjetas: TarjetasService,
    private readonly events: EventsService,
    private readonly buzon: BuzonService,
    @InjectRepository(AvisoEnviado) private readonly enviados: Repository<AvisoEnviado>,
    private readonly estados: EstadosTarjetaService,
  ) {}

  onApplicationBootstrap() {
    if (!this.api.disponible) return this.log.log('Bot sin configurar (TELEGRAM_BOT_TOKEN en .env)');
    // Fuera del servidor no: Telegram solo admite uno encendido y le quitaria los mensajes al de produccion
    this.local = process.env.NODE_ENV !== 'production';
    if (this.local && process.env.TELEGRAM_LOCAL?.trim().toLowerCase() !== 'si') return this.log.log('Bot apagado en desarrollo: atiende el del servidor. Para probarlo aqui, TELEGRAM_LOCAL=si en .env');
    void this.escuchar();
    if (this.local) return this.log.log('Bot en modo de prueba: solo atiende al administrador'); // y no avisa pagos a nadie
    const revisar = () => void this.revisar(new Date());
    this.relojes.push(setTimeout(revisar, 60_000).unref(), setInterval(revisar, HORA).unref());
  }

  onApplicationShutdown() {
    this.corte.abort();
    this.relojes.forEach((r) => clearTimeout(r));
  }

  // ---------------------------------------------------------------- Cuenta

  async estado(UsuarioId: number) {
    const chat = await this.chats.findOneBy({ UsuarioId }).catch((e) => { if (faltaColumna(e)) return undefined; throw e; });
    return { Disponible: this.api.disponible, Bot: this.bot, Conectado: !!chat, Error: chat === undefined ? faltaScript(SCRIPT).message : this.error };
  }

  /** Quien abra este enlace queda conectado a la cuenta: vale una vez y por pocos minutos. */
  async enlace(UsuarioId: number): Promise<{ Enlace: string }> {
    if (!this.bot) throw new ServiceUnavailableException(this.error ?? 'El bot aún no está listo. Intente en un momento');
    await this.chats.findOneBy({ UsuarioId }).catch((e) => exigirScript(e, SCRIPT));
    for (const [c, v] of this.codigos) if (v.UsuarioId === UsuarioId || v.hasta < Date.now()) this.codigos.delete(c);
    const codigo = randomBytes(24).toString('base64url');
    this.codigos.set(codigo, { UsuarioId, hasta: Date.now() + VALIDEZ });
    return { Enlace: `https://t.me/${this.bot}?start=${codigo}` };
  }

  async desconectar(UsuarioId: number): Promise<{ mensaje: string }> {
    const chat = await this.chats.findOneBy({ UsuarioId }).catch((e) => exigirScript(e, SCRIPT));
    if (chat) {
      await this.chats.delete({ UsuarioId });
      await this.enviar(chat.ChatId, 'Este chat ya no está conectado a su cuenta.', { reply_markup: { remove_keyboard: true } }).catch(() => undefined);
    }
    return { mensaje: 'Telegram desconectado' };
  }

  private async conectar(ChatId: number, codigo: string): Promise<void> {
    const pedido = this.codigos.get(codigo);
    this.codigos.delete(codigo);
    if (!pedido || pedido.hasta < Date.now()) return this.enviar(ChatId, 'Ese enlace ya venció. Pida uno nuevo en la app: Mi perfil, Conexiones, Telegram.');
    const { UsuarioId } = pedido;
    await this.chats.manager.transaction(async (m) => {
      await m.delete(TelegramChat, [{ UsuarioId }, { ChatId }]);
      await m.insert(TelegramChat, { UsuarioId, ChatId });
    });
    this.events.emitir(UsuarioId, 'telegram');
    const usuario = await this.usuarios.findById(UsuarioId);
    await this.enviar(ChatId, `👋 ¡Hola, ${nombrePila(usuario)}! Este chat ya queda conectado: escríbame cuando quiera.\n\n${SOY}`, { reply_markup: TECLADO });
  }

  // ---------------------------------------------------------------- Mensajes

  private async escuchar(): Promise<void> {
    let offset = 0;
    let espera = 2_000;
    while (!this.corte.signal.aborted) {
      try {
        if (!this.bot) {
          this.bot = (await this.api.llamar<{ username: string }>('getMe', {}, this.corte.signal)).username;
          this.log.log('Bot listo');
          // Lo que se lee antes de pulsar Iniciar y en el perfil del bot
          await this.api.llamar('setMyDescription', { description: PRESENTACION }).catch(() => undefined);
          await this.api.llamar('setMyShortDescription', { short_description: 'Anoto sus gastos y le digo en qué se va su dinero. Se conecta desde FinanzasDon.' }).catch(() => undefined);
          await this.api.llamar('setMyCommands', { commands: COMANDOS.map(([command, description]) => ({ command, description })) }).catch(() => undefined);
        }
        const nuevas = await this.api.llamar<Actualizacion[]>('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'edited_message', 'callback_query'] }, this.corte.signal);
        this.error = null;
        espera = 2_000;
        if (nuevas.length) offset = nuevas.at(-1)!.update_id + 1;
        // Cada chat en su orden, y todos a la vez: el reporte de uno no hace esperar a los demas
        const porChat = new Map<number, Actualizacion[]>();
        for (const a of nuevas) {
          const id = chatDe(a)?.id ?? 0;
          porChat.set(id, [...(porChat.get(id) ?? []), a]);
        }
        await Promise.all([...porChat.values()].map(async (suyas) => { for (const a of suyas) await this.atender(a); }));
      } catch (e) {
        if (this.corte.signal.aborted) return;
        const { codigo, espera: pedida } = e instanceof ErrorTelegram ? e : new ErrorTelegram(0);
        this.error = codigo === 401 || codigo === 404 ? 'Telegram no aceptó la llave del bot' : codigo === 409 ? 'El bot ya está encendido en otro lugar' : 'No se pudo conectar con Telegram';
        this.log.warn(this.error);
        if (codigo === 401 || codigo === 404) { this.bot = null; return; } // no se arregla reintentando
        await pausa(Math.max(espera, pedida * 1000));
        espera = Math.min(espera * 2, ESPERA_MAX);
      }
    }
  }

  /** Un mensaje con problemas no detiene los demas. */
  async atender(a: Actualizacion): Promise<void> {
    const chat = chatDe(a);
    if (!chat || chat.type !== 'private') return; // en un grupo lo verian otros
    try {
      const inicio = /^\/start (\S+)$/.exec(a.message?.text ?? '');
      if (inicio && (!this.local || (await this.usuarios.findById(this.codigos.get(inicio[1])?.UsuarioId ?? 0))?.Rol === 'A')) return await this.conectar(chat.id, inicio[1]);
      const suyo = await this.chats.findOneBy({ ChatId: chat.id });
      const usuario = suyo && (await this.usuarios.findById(suyo.UsuarioId));
      if (this.local && usuario?.Rol !== 'A') return await this.enviar(chat.id, MANTENIMIENTO); // no se anota nada
      if (!usuario || (usuario.Estado ?? 'A') !== 'A') return await this.enviar(chat.id, '👋 ¡Hola! Soy el asistente de <b>FinanzasDon</b> 🤖\n\nEste chat no está conectado a ninguna cuenta. Conéctelo una sola vez en la app: <b>Mi perfil → Conexiones → Telegram</b>.');
      if (a.edited_message) await this.enviar(chat.id, 'Vi que editó su mensaje, pero eso no cambia lo anotado. Escríbame, por ejemplo: <b>era 18</b>');
      else if (a.callback_query) await this.alTocar(usuario, chat.id, a.callback_query);
      else if (a.message?.text) await this.alEscribir(usuario, chat.id, a.message.text, new Date(a.message.date * 1000));
      else await this.enviar(chat.id, 'Por ahora solo entiendo texto. Cuénteme, por ejemplo: <b>gasté 15 en almuerzo</b>');
    } catch (e) {
      // Sin el texto del mensaje: son datos de la persona
      if (!(e instanceof HttpException)) this.log.error(`No se pudo atender un mensaje: ${e instanceof Error ? e.message : 'error'}`);
      const suyo = e instanceof HttpException && e.getStatus() < 500;
      // Los botones de algo ya eliminado se quitan de ese mensaje
      const viejo = suyo && e.getStatus() === 404 ? a.callback_query?.message?.message_id : undefined;
      await this.enviar(chat.id, suyo ? e.message : 'No se pudo completar. Vea en «últimos» si se registró antes de repetirlo.', {}, viejo).catch(() => undefined);
    } finally {
      if (a.callback_query) await this.api.llamar('answerCallbackQuery', { callback_query_id: a.callback_query.id }).catch(() => undefined);
    }
  }

  private async alEscribir(usuario: Usuario, chat: number, original: string, cuando: Date): Promise<void> {
    const texto = original.replace(/^[^\p{L}\d+/¿¡•-]+/u, '') // el dibujo de los botones
      .replace(/^(?:hola|hey|oye|buen[oa]s?(?: d[ií]as| tardes| noches)?)(?: [\p{L}]+)?[,.! ]+(?=.*(?:\d|cu[aá]nto|reporte|resumen|ver |mis |gast|pdf))/iu, '');
    const orden = plano(texto).replace(/^\//, '').replace(/@\w+$/, '').replace(/[¿?¡!.]+$|^[¿¡]+/g, '').trim();
    const espera = this.esperas.get(chat);
    this.esperas.delete(chat);
    const vigente = espera && +cuando - espera.desde < PACIENCIA ? espera : undefined;
    if (vigente?.que === 'igual' && /^(?:SI|(?:SI )?(?:ES )?EL MISMO|MISMO|(?:NO )?(?:ES )?OTRO|NO)$/.test(orden)) return this.resolver(usuario, chat, vigente.duda, /OTRO|^NO$/.test(orden) ? 0 : vigente.Id);
    if (vigente?.que === 'pago' && vigente.pago.Otro && /^(?:SI|(?:SI )?(?:ES )?EL MISMO|MISMO|(?:NO )?(?:ES )?OTRO(?: PAGO)?|NO)$/.test(orden)) return /OTRO|^NO$/.test(orden) ? this.pagar(usuario, chat, vigente.pago, vigente.desde) : this.enviar(chat, MISMO_PAGO);
    if (/^(?:CANCELAR|NO|NADA)$/.test(orden)) return this.enviar(chat, 'De acuerdo, lo dejo como está 👍');
    // "hoy" responde a que fecha fue; en otro momento pide el reporte del dia
    if (vigente?.que === 'F') { await this.responder(usuario, chat, vigente, texto, cuando); return; }
    if (['AYUDA', 'HELP'].includes(orden)) return this.enviar(chat, AYUDA, { reply_markup: TECLADO });
    if (/^(?:START|INICIO|(?:Y )?(?:TU )?QUIEN (?:ERES|ES|SOS)(?: TU| USTED)?|QUE (?:ERES|HACES|HACE|PUEDES? HACER|SABES? HACER)|COMO (?:FUNCIONAS?|TE USO|SE USA))$/.test(orden)) return this.enviar(chat, `👋 ¡Hola, ${nombrePila(usuario)}!\n\n${SOY}`, { reply_markup: TECLADO });
    if (/^(?:MENU|(?:HOLA|BUEN[OA]S?|HEY|OYE|QUE TAL)\b[^0-9]*)$/.test(orden)) return this.enviar(chat, `👋 ¡${cuando.getHours() < 12 ? 'Buenos días' : cuando.getHours() < 19 ? 'Buenas tardes' : 'Buenas noches'}, ${nombrePila(usuario)}!\n\n${SALUDO}`, { reply_markup: TECLADO });
    if (/^(?:MUCHAS )?GRACIAS$|^(?:OK|LISTO|YA)$/.test(orden)) return this.enviar(chat, 'A usted 🙌 Aquí estoy cuando gaste algo.');
    const anotar = /^(?:ANOTAR |REGISTRAR |NUEVO )?(GASTO|INGRESO)$/.exec(orden);
    if (anotar) return this.preguntarMonto(usuario, chat, anotar[1] === 'INGRESO', cuando);
    if (/^(?:VER )?(?:MIS )?(?:GASTOS|REPORTES?)$/.test(orden)) return this.enviar(chat, '📊 ¿De cuándo quiere ver sus gastos?', VER);
    if (orden === 'DESCONECTAR') { await this.desconectar(usuario.Id); return this.events.emitir(usuario.Id, 'telegram'); }
    if (/^(?:VER |MIS |LOS )?ULTIMOS(?: GASTOS| MOVIMIENTOS)?$/.test(orden)) return this.enviar(chat, await this.ultimos(usuario));
    if (/^(?:VER |MUESTRAME |QUE )?(?:MIS |LAS )?TARJETAS(?: TENGO)?$/.test(orden)) return this.enviar(chat, await this.misTarjetas(usuario, cuando));
    const pago = leerPago(texto, await this.tarjetas.listar(usuario.Id), cuando);
    if (pago === 'dudoso') return this.enviar(chat, '📅 Ese día no existe o todavía no llega. Dígamelo así: <b>pagué 200 de la Gold ayer</b>');
    if (pago) return this.pagar(usuario, chat, pago, +cuando);
    if (/^(?:YA )?CUANTO (?:DINERO |PLATA )?(?:ME QUEDA|PUEDO GASTAR|TENGO)\b/.test(orden)) return this.enviar(chat, await this.queda(usuario, cuando), VER);
    if (/\b(?:DEBO|DEUDA|PAGAR)\b/.test(orden) && /^(?:CUANTO|QUE|CUANDO|VER|MI)\b/.test(orden)) return this.enviar(chat, `Lo que debe lo ve en la app, en <b>Wallet</b>: sale de los estados de cuenta que sube ahí.\n\n${await this.misTarjetas(usuario, cuando)}`);
    if (/\b(?:ME EQUIVOQUE|ESTA MAL|ME CONFUNDI)\b/.test(orden)) return this.elegirMovimiento(usuario, chat, 'v', '');
    const cambio = /^(ELIMINAR?|BORRAR?|QUITAR?|EDITAR?|CORREGIR|CORRIGE|CAMBIAR?|MODIFICAR?)\b(.*)$/.exec(orden);
    if (cambio) return this.elegirMovimiento(usuario, chat, /^(?:ELIM|BORR|QUIT)/.test(cambio[1]) ? 'x' : 'v', cambio[2]);
    const periodo = texto.trim().includes('\n') ? null : leerPeriodo(texto, cuando);
    if (periodo) return this.pedirReporte(usuario, chat, periodo, texto, cuando);
    if (vigente && (await this.responder(usuario, chat, vigente, texto, cuando)) !== false) return;
    const era = /^(?:no,? )?(?:era|eran|fue|fueron) (.+)$/i.exec(texto.trim());
    if (era) return this.corregir(usuario, chat, era[1], cuando);

    const { partes, dudoso } = separar(texto, cuando);
    if (dudoso) return this.enviar(chat, 'Creo que son dos gastos. Mándemelos en líneas separadas y anoto los dos:\n\n<b>15 almuerzo</b>\n<b>8 taxi</b>');
    if (partes.length > MAX_JUNTOS) return this.enviar(chat, `Escriba hasta ${MAX_JUNTOS} por mensaje. No se registró ninguno.`);
    if (!partes.length) return this.enviar(chat, '🤔 No le entendí. Dígame cuánto y en qué, así:\n\n<b>gasté 15 en almuerzo</b>');
    for (const p of partes) await this.registrar(usuario, chat, p, cuando, { varios: partes.length > 1 });
  }

  private async preguntarMonto(usuario: Usuario, chat: number, ingreso: boolean, cuando: Date): Promise<void> {
    this.exigirPermiso(usuario);
    this.esperas.set(chat, { que: 'monto', ingreso, desde: +cuando });
    return this.enviar(chat, ingreso ? '💰 ¿Cuánto recibió? Escriba solo el número.' : '💸 ¿Cuánto gastó? Escriba solo el número.');
  }

  private exigirPermiso(usuario: Usuario, modulo = 'transacciones'): void {
    if (usuario.Bloqueados?.split(',').includes(modulo)) throw new HttpException('No tiene acceso a registrar movimientos. Pídalo al administrador.', 403);
  }

  private async registrar(usuario: Usuario, chat: number, texto: string, cuando: Date, { varios = false, elegida, nuevo, mensaje }: Opciones = {}): Promise<void> {
    const decir = (t: string) => this.enviar(chat, varios ? `«${esc(texto)}»: no se registró. ${t}` : t);
    const tarjetas = await this.tarjetas.listar(usuario.Id);
    const a = leerAnotacion(texto, tarjetas, cuando);
    if (!a) return this.sinMonto(usuario, chat, texto, cuando, varios);
    if (a === 'dudoso') return decir(await this.porQue(usuario, texto, cuando));
    this.exigirPermiso(usuario);
    if (!a.Descripcion) {
      if (!varios) this.esperas.set(chat, { que: 'detalle', texto, desde: +cuando });
      if (varios) return decir('Falta en qué fue.');
      const opciones = (await this.categorias.listar(a.ingreso ? 'I' : 'G')).map((c) => ({ text: c.Nombre, callback_data: `k:${c.Id}` }));
      return this.enviar(chat, `<b>${formatMoney(a.Monto)}</b>. ${a.ingreso ? '¿De qué fue?' : '¿En qué fue?'} Escríbalo o elija:`, { reply_markup: { inline_keyboard: enFilas(opciones) } });
    }
    const [categorias, historial] = await Promise.all([this.categorias.listar(), this.transacciones.listar(usuario.Id, {})]);
    const previos = historial.map((t) => ({ ...t, Fecha: toDateInputValue(t.Fecha) }));
    const ingresos = categorias.filter((c) => c.Tipo === 'I');
    const palabras = plano(a.Descripcion).split(' ');
    const categoria = elegida ?? (a.ingreso
      ? (ingresos.find((c) => palabras.includes(plano(c.Nombre))) ?? ingresos.find((c) => /OTROS/.test(plano(c.Nombre))) ?? ingresos[0])
      : (categoriaDeMotivo(a.Descripcion, categorias, previos) ?? sugerirCategoria(a.Descripcion, categorias, previos)));
    const dto = transaccionSchema.safeParse({
      CategoriaId: categoria?.Id, Monto: a.Monto, Fecha: a.Fecha, Descripcion: a.Descripcion, TarjetaId: a.TarjetaId ?? undefined,
      Hora: a.esHoy ? `${String(cuando.getHours()).padStart(2, '0')}:${String(cuando.getMinutes()).padStart(2, '0')}` : undefined,
    });
    if (!dto.success) return decir(dto.error.issues[0].message);
    // Puede ser el mismo dos veces, o el que ya entro por el correo del banco
    // Si dijo con que pago y el otro salio de otra tarjeta, es otro
    const iguales = nuevo ? [] : previos.filter((t) => t.Monto === a.Monto && (t.Fecha === a.Fecha || (a.esHoy && haceRato(t, cuando))) && (t.categoria.Tipo === 'I') === a.ingreso
      && !(a.efectivo ? t.TarjetaId : a.TarjetaId && conOtroMedio(a.Descripcion, a.TarjetaId, t, tarjetas)));
    if (iguales.length && varios) return decir(`Ya hay uno de ${formatMoney(a.Monto)} ese día (${esc(iguales[0].Descripcion || iguales[0].categoria.Nombre)}). Si es otro, mándemelo solo.`);
    if (iguales.length) return this.preguntarIgual(chat, { chat, texto, desde: +cuando, elegida }, a.Monto, iguales, tarjetas);
    const { Id } = await this.transacciones.crear(usuario.Id, dto.data);
    this.ultimo.set(chat, Id);
    this.events.emitir(usuario.Id, 'transacciones');
    const preguntar = !a.ingreso && !a.TarjetaId && !a.efectivo;
    if (preguntar && !varios) this.esperas.set(chat, { que: 'medio', Id, desde: +cuando });
    await this.mostrar(usuario, chat, Id, { preguntar, mensaje });
  }

  /** Ese dia ya hay uno del mismo monto, por ejemplo el que llego por el correo del banco: no se anota hasta saber si es otro */
  private async preguntarIgual(chat: number, duda: Duda, monto: number, iguales: { Id: number; Hora?: string | null; Descripcion: string | null; Motivo?: string | null; TarjetaId?: number | null; categoria: { Nombre: string } }[], tarjetas: Tarjeta[]): Promise<void> {
    for (const [k, d] of this.dudas) if (Date.now() - d.desde > PACIENCIA) this.dudas.delete(k);
    const id = randomInt(1, 999_999_999);
    this.dudas.set(id, duda);
    const lista = [...iguales].sort((x, y) => Number(!!x.Motivo) - Number(!!y.Motivo) || (y.Hora ?? '').localeCompare(x.Hora ?? '')).slice(0, 3); // primero los que aun no dicen en que fueron
    this.esperas.set(chat, { que: 'igual', duda: id, Id: lista[0].Id, desde: duda.desde });
    const quien = (t: (typeof lista)[0]) => t.Descripcion || t.categoria.Nombre;
    const medio = (t: (typeof lista)[0]) => { const x = tarjetas.find((y) => y.Id === t.TarjetaId); return x && conIcono(x); };
    return this.enviar(chat, [
      `⚠️ <b>Ese día ya hay ${lista.length > 1 ? 'otros' : 'uno'} de ${formatMoney(monto)}</b>`, ...lista.map((t) => `• ${esc([quien(t), t.Motivo, t.Hora && formatHora(t.Hora), medio(t)].filter(Boolean).join(' · '))}`), '', '¿Es el mismo? Todavía no anoté nada.',
    ].join('\n'), { reply_markup: { inline_keyboard: [
      ...lista.map((t) => [{ text: lista.length > 1 ? `✅ Es el de ${quien(t).slice(0, 30)}` : '✅ Sí, es el mismo', callback_data: `i:${id}:${t.Id}` }]), [{ text: '➕ No, es otro', callback_data: `i:${id}:0` }],
    ] } });
  }

  /** Id 0: es otro y se anota. Si no, al que ya estaba se le pone en que fue, y no se repite */
  private async resolver(usuario: Usuario, chat: number, id: number, Id: number, mensaje?: number): Promise<void> {
    const duda = this.dudas.get(id);
    if (duda?.chat !== chat) return this.enviar(chat, 'Eso ya quedó atrás. Si falta anotarlo, escríbalo otra vez.');
    this.exigirPermiso(usuario);
    const cuando = new Date(duda.desde);
    if (!Id) { this.dudas.delete(id); return this.registrar(usuario, chat, duda.texto, cuando, { elegida: duda.elegida, nuevo: true, mensaje }); }
    const [t] = await this.uno(usuario, Id);
    this.dudas.delete(id);
    const a = leerAnotacion(duda.texto, await this.tarjetas.listar(usuario.Id), cuando);
    const dicho = a && a !== 'dudoso' ? a : null;
    const categorias = await this.categorias.listar(t.categoria.Tipo);
    const motivo = (dicho?.Descripcion ?? '').replace(/[^\p{L}\p{M}\d ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_MOTIVO);
    const dice = motivo && plano(motivo) !== plano(t.Descripcion ?? '') && !categorias.some((c) => plano(c.Nombre) === plano(motivo));
    const categoria = duda.elegida ?? (/^OTROS/.test(plano(t.categoria.Nombre)) && motivo ? categoriaDeMotivo(motivo, categorias) : undefined);
    const dto = transaccionParcialSchema.safeParse({
      ...(dice && !t.Motivo ? { Motivo: motivo } : {}), ...(categoria && categoria.Id !== t.CategoriaId ? { CategoriaId: categoria.Id } : {}), ...(!t.TarjetaId && dicho?.TarjetaId ? { TarjetaId: dicho.TarjetaId } : {}),
    });
    if (dto.success && Object.keys(dto.data).length) {
      await this.transacciones.actualizar(usuario.Id, Id, dto.data);
      this.events.emitir(usuario.Id, 'transacciones');
    }
    this.ultimo.set(chat, Id);
    return this.mostrar(usuario, chat, Id, { mensaje, titulo: '👍 Es el mismo: no lo repetí' });
  }

  /** No hay monto: si se entiende en que fue, se pregunta cuanto; si no, se dice como escribirlo */
  private async sinMonto(usuario: Usuario, chat: number, texto: string, cuando: Date, varios: boolean): Promise<void> {
    const dicho = /^(?:ya )?(?:(gast[eé]|pagu[eé]|compr[eé])|(recib[ií]|cobr[eé]|me pagaron))\s+(?:en |de |por |unos? |unas? )?/iu.exec(`${texto.trim()} `);
    const motivo = (dicho ? texto.trim().slice(dicho[0].length) : texto.trim()).trim();
    const corto = motivo.length <= 60 && !motivo.includes('\n');
    if (!varios && corto && (dicho || categoriaDeMotivo(motivo, await this.categorias.listar()))) {
      this.exigirPermiso(usuario);
      const ingreso = !!dicho?.[2];
      this.esperas.set(chat, { que: 'monto', ingreso, motivo, desde: +cuando });
      return this.enviar(chat, `${ingreso ? '💰' : '💸'} Me faltó el monto. ¿Cuánto ${motivo ? `fue «${esc(motivo)}»` : ingreso ? 'recibió' : 'gastó'}?\nEscriba solo el número.`);
    }
    if (varios) return this.enviar(chat, `«${esc(texto.slice(0, 60))}»: no se registró 🤔 Le falta el monto. Así: <b>15 almuerzo</b>`);
    return this.enviar(chat, '🤔 No le entendí. Pruebe así:\n\n✍️ <b>gasté 15 en almuerzo</b>\n💳 <b>pagué 200 de la Gold</b>\n📊 <b>reporte de este mes</b>\n\nO use los botones de abajo 👇', { reply_markup: TECLADO });
  }

  /** Que parte no se entendio, con el ejemplo para escribirlo bien */
  private async porQue(usuario: Usuario, texto: string, cuando: Date): Promise<string> {
    const sinDia = texto.replace(/(?:el )?\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?| de [a-z]{4,}(?: del? \d{4})?)/i, ' ').trim();
    if (sinDia !== texto.trim() && leerAnotacion(sinDia, await this.tarjetas.listar(usuario.Id), cuando) !== 'dudoso') return '📅 Ese día no existe o todavía no llega. Escríbalo así:\n\n<b>15 almuerzo ayer</b>\n<b>15 almuerzo 28/12</b>';
    if ((sinDia.match(/\d[\d.,]*/g) ?? []).length > 1) return '🤔 Veo más de un número y no sé cuál es el monto. Deje solo lo que pagó:\n\n<b>gasté 15 en almuerzo</b>';
    return '🤔 No me quedó claro el monto. Escríbalo en soles, mayor que cero:\n\n<b>15.50 almuerzo</b>';
  }

  /** Lo que la persona escribe despues de una pregunta del bot. false: no la estaba respondiendo */
  private async responder(usuario: Usuario, chat: number, e: Espera, texto: string, cuando: Date): Promise<void | false> {
    if (e.que === 'igual') return false; // escribio otra cosa: los botones de la pregunta siguen sirviendo
    const tarjetas = await this.tarjetas.listar(usuario.Id);
    const suelto = leerAnotacion(texto, tarjetas, cuando);
    if (e.que === 'pago') {
      const { pago } = e;
      if (pago.Otro) { this.esperas.set(chat, e); return false; } // solo falta decir si es otro
      if (!pago.TarjetaId) { const t = medioEscrito(texto, tarjetas.filter((x) => x.Tipo === 'C')); return t ? this.pagar(usuario, chat, { ...pago, TarjetaId: t }, e.desde) : false; }
      if (!pago.Monto) return suelto && suelto !== 'dudoso' && !suelto.Descripcion ? this.pagar(usuario, chat, { ...pago, Monto: suelto.Monto }, e.desde) : false;
      const cuenta = medioEscrito(texto, tarjetas.filter((x) => x.Tipo === 'D'));
      return cuenta === undefined ? false : this.pagar(usuario, chat, { ...pago, CuentaId: cuenta }, e.desde);
    }
    if (e.que === 'monto') {
      const signo = e.ingreso && !/^\+/.test(texto.trim()) ? '+' : '';
      if (suelto && suelto !== 'dudoso') return this.registrar(usuario, chat, `${signo}${texto.trim()}${e.motivo && !suelto.Descripcion ? ` ${e.motivo}` : ''}`, cuando);
      this.esperas.set(chat, e);
      return this.enviar(chat, 'Escriba solo el número, por ejemplo: <b>15.50</b>\nSi ya no quiere anotar nada: <b>cancelar</b>');
    }
    if (e.que === 'detalle') return suelto || texto.includes('\n') ? false : this.registrar(usuario, chat, `${e.texto} ${texto}`, cuando);
    if (e.que === 'medio') {
      const TarjetaId = medioEscrito(texto, tarjetas);
      return TarjetaId === undefined ? false : this.cambiar(usuario, chat, e.Id, { TarjetaId });
    }
    const otraVez = (t: string) => { this.esperas.set(chat, e); return this.enviar(chat, `${t}\nPara dejarlo como está: <b>cancelar</b>`); };
    if (e.que === 'M') return suelto && suelto !== 'dudoso' && !suelto.Descripcion ? this.cambiar(usuario, chat, e.Id, { Monto: suelto.Monto }) : otraVez('Escriba solo el monto, por ejemplo: <b>18.50</b>');
    if (e.que === 'F') { const Fecha = leerFecha(texto, cuando); return Fecha ? this.cambiar(usuario, chat, e.Id, { Fecha }) : otraVez('No entendí la fecha. Escriba: hoy, ayer o 28/12'); }
    return this.cambiar(usuario, chat, e.Id, { Descripcion: texto.replace(/\s+/g, ' ').trim().slice(0, 200) });
  }

  /** Pregunta lo que falte del pago y lo guarda donde lo guarda «Ya pagué» en la web: se descuenta y no es un gasto. */
  private async pagar(usuario: Usuario, chat: number, pago: Pago, desde: number): Promise<void> {
    this.exigirPermiso(usuario, 'buzon');
    const tarjetas = await this.tarjetas.listar(usuario.Id);
    const [creditos, cuentas] = [tarjetas.filter((t) => t.Tipo === 'C'), tarjetas.filter((t) => t.Tipo === 'D')];
    if (!creditos.length) return this.enviar(chat, 'Aún no tiene tarjetas de crédito en la app. Agréguela en <b>Wallet</b>.');
    const TarjetaId = pago.TarjetaId ?? (creditos.length === 1 ? creditos[0].Id : undefined);
    const CuentaId = pago.CuentaId === undefined && !cuentas.length ? null : pago.CuentaId;
    const sabido = { ...pago, TarjetaId, CuentaId };
    const preguntar = (texto: string, botones: Boton[] = []) => {
      this.esperas.set(chat, { que: 'pago', pago: sabido, desde });
      return this.enviar(chat, texto, botones.length ? { reply_markup: { inline_keyboard: enFilas(botones, 1) } } : {});
    };
    if (!TarjetaId) return preguntar('¿Qué tarjeta pagó?', creditos.map((t) => ({ text: conIcono(t), callback_data: `g:t:${t.Id}` })));
    const tarjeta = creditos.find((t) => t.Id === TarjetaId);
    if (!tarjeta) return this.enviar(chat, 'Esa tarjeta ya no está en su Wallet.');
    if (!pago.Monto) return preguntar(`<b>${esc(conIcono(tarjeta))}</b>\n\n¿Cuánto pagó? Escriba solo el número.`);
    if (CuentaId === undefined) return preguntar(`<b>${formatMoney(pago.Monto)}</b> de ${esc(conIcono(tarjeta))}.\n\n¿De qué cuenta salió?`, [...cuentas.map((t) => ({ text: conIcono(t), callback_data: `g:c:${t.Id}` })), { text: 'Otra cuenta o efectivo', callback_data: 'g:c:0' }]);
    const dto = pagoTarjetaSchema.safeParse({ TarjetaId, CuentaId, Fecha: pago.Fecha, Monto: pago.Monto, Otro: pago.Otro });
    if (!dto.success) return this.enviar(chat, dto.error.issues[0].message);
    const { Id, Repetido } = await this.buzon.anotarPago(usuario.Id, dto.data);
    if (Repetido) {
      this.esperas.set(chat, { que: 'pago', pago: { ...sabido, Otro: true }, desde });
      return this.enviar(chat, `⚠️ <b>Ese pago ya está anotado</b>\n${formatMoney(pago.Monto)} · ${esc(conIcono(tarjeta))} · ${formatDate(Repetido.Fecha)}${Repetido.DelBanco ? '\nLo leí del correo de su banco.' : ''}\n\n¿Es el mismo? Todavía no anoté nada.`,
        { reply_markup: { inline_keyboard: [[{ text: '✅ Sí, es el mismo', callback_data: 'g:i:0' }], [{ text: '➕ No, es otro', callback_data: 'g:o:0' }]] } });
    }
    this.ultimo.delete(chat);
    if (Id) this.ultimoPago.set(chat, Id);
    const cuenta = cuentas.find((t) => t.Id === CuentaId);
    return this.enviar(chat, [
      '✅ Pago de tarjeta anotado', `<b>${formatMoney(pago.Monto)}</b> · ${esc(conIcono(tarjeta))}`, `${formatDate(pago.Fecha)}${cuenta ? ` · desde ${esc(conIcono(cuenta))}` : ''}`,
      '\nYa se descuenta de su tarjeta. No cuenta como gasto.',
    ].filter(Boolean).join('\n'), Id ? { reply_markup: { inline_keyboard: [[{ text: '🗑 Eliminar', callback_data: `g:x:${Id}` }]] } } : {});
  }

  /** Botones de un pago: t tarjeta, c cuenta, n pago nuevo, i es el mismo, o es otro, x y X eliminar */
  private async tocarPago(usuario: Usuario, chat: number, que: string, valor: number, mensaje: number): Promise<void> {
    this.exigirPermiso(usuario, 'buzon');
    const e = this.esperas.get(chat);
    this.esperas.delete(chat);
    const hoy = { Fecha: toDateInputValue(new Date()) };
    if (que === 'n') return this.pagar(usuario, chat, hoy, Date.now());
    if (que === 'i') return this.enviar(chat, MISMO_PAGO, {}, mensaje);
    if (que === 'o') return e?.que === 'pago' && e.pago.Otro ? this.pagar(usuario, chat, e.pago, e.desde) : this.enviar(chat, 'Eso ya quedó atrás. Para anotar otro pago: <b>pagué mi tarjeta</b>');
    if (que === 't') return this.pagar(usuario, chat, { ...(e?.que === 'pago' && !e.pago.Otro ? e.pago : hoy), TarjetaId: valor }, e?.desde ?? Date.now());
    if (que === 'c') return e?.que === 'pago' && !e.pago.Otro ? this.pagar(usuario, chat, { ...e.pago, CuentaId: valor || null }, e.desde) : this.enviar(chat, 'Eso ya quedó atrás. Para anotar otro pago: <b>pagué mi tarjeta</b>');
    if (que === 'x') return this.enviar(chat, '¿Eliminar este pago? Volverá a contar como deuda de la tarjeta.', { reply_markup: { inline_keyboard: [[{ text: 'Sí, eliminar', callback_data: `g:X:${valor}` }], [{ text: 'No, dejarlo', callback_data: 'g:z:0' }]] } }, mensaje);
    if (que === 'z') return this.enviar(chat, 'De acuerdo, el pago sigue anotado 👍', {}, mensaje);
    await this.buzon.quitarPago(usuario.Id, valor);
    if (this.ultimoPago.get(chat) === valor) this.ultimoPago.delete(chat);
    return this.enviar(chat, '🗑 Pago eliminado.', {}, mensaje);
  }

  // ---------------------------------------------------------------- Avisos

  /** Cada hora, de dia: pagos de tarjeta que se acercan y el limite del mes. Cada aviso, una sola vez. */
  async revisar(ahora: Date): Promise<void> {
    if (ahora.getHours() < 8 || ahora.getHours() >= 22) return;
    const chats = await this.chats.find().catch((): TelegramChat[] => []); // sin 019 nadie esta conectado
    for (const c of chats) await this.avisar(c, ahora).catch((e) => this.log.error(`Usuario ${c.UsuarioId}, aviso: ${e instanceof Error ? e.message : 'error'}`));
  }

  /** Lo ya pagado de cada tarjeta, con la misma cuenta de la web y del correo: un pago anotado y avisado por el banco suma una vez */
  private async pagado(usuario: Usuario, lista: Transaccion[], tarjetas: Tarjeta[], ahora: Date) {
    const [{ Tarjetas: estados }, { Pagos, Movimientos }] = await Promise.all([this.estados.listar(usuario.Id), this.buzon.estado(usuario.Id)]);
    return { estados, pagos: pagosPorVencimiento(tarjetas, lista, internosDelBuzon({}, Movimientos, Pagos, tarjetas), estados, estados, ahora) };
  }

  private async avisar({ UsuarioId, ChatId }: TelegramChat, ahora: Date): Promise<void> {
    const usuario = await this.usuarios.findById(UsuarioId);
    if (!usuario || (usuario.Estado ?? 'A') !== 'A') return;
    const [{ lista, tarjetas }, plan] = await Promise.all([this.movimientos(usuario), this.usuarios.planMensual(UsuarioId, ahora)]);
    const avisos = calcularAvisos({ transacciones: lista, tarjetas, plan, ...(await this.pagado(usuario, lista, tarjetas, ahora)) }, ahora).filter((a) => a.tipo === 'pago' || a.tipo === 'gasto');
    for (const a of avisos) {
      const AvisoId = `tg-${a.id}`;
      if (await this.enviados.existsBy({ UsuarioId, AvisoId })) continue;
      await this.enviados.insert({ UsuarioId, AvisoId }); // antes de enviar: si la base falla, no se repite cada hora
      const tarjeta = /^pago-(\d+)-/.exec(a.id)?.[1];
      const boton = a.tipo === 'pago' && { reply_markup: { inline_keyboard: [[{ text: '✅ Ya la pagué', callback_data: tarjeta ? `g:t:${tarjeta}` : 'g:n:0' }]] } };
      try {
        await this.enviar(ChatId, `${a.tipo === 'pago' ? '⏰' : '⚠️'} <b>${esc(a.titulo)}</b>\n${esc(a.detalle)}`, boton || {});
      } catch (e) {
        await this.enviados.delete({ UsuarioId, AvisoId }); // se reintenta en una hora
        throw e;
      }
    }
  }

  /** "era 18.50", "era taxi", "era ayer", "era con yape": corrige lo ultimo que se anoto en este chat */
  private async corregir(usuario: Usuario, chat: number, texto: string, cuando: Date): Promise<void> {
    const Id = this.ultimo.get(chat);
    const pago = this.ultimoPago.get(chat);
    if (!Id && pago) return this.enviar(chat, 'Lo último que anotó fue un pago de tarjeta. Para corregirlo, elimínelo y dígamelo otra vez, por ejemplo: <b>pagué 200 de la Gold</b>', { reply_markup: { inline_keyboard: [[{ text: '🗑 Eliminar ese pago', callback_data: `g:x:${pago}` }]] } });
    if (!Id) return this.elegirMovimiento(usuario, chat, 'v', '');
    const tarjetas = await this.tarjetas.listar(usuario.Id);
    const Fecha = leerFecha(texto, cuando);
    const TarjetaId = medioEscrito(texto, tarjetas);
    if (Fecha) return this.cambiar(usuario, chat, Id, { Fecha });
    if (TarjetaId !== undefined) return this.cambiar(usuario, chat, Id, { TarjetaId });
    const a = leerAnotacion(texto, tarjetas, cuando);
    if (a === 'dudoso') return this.enviar(chat, '🤔 No me quedó claro. Escriba, por ejemplo: <b>era 18</b>');
    if (!a) return this.cambiar(usuario, chat, Id, { Descripcion: texto.slice(0, 200) });
    return this.cambiar(usuario, chat, Id, { Monto: a.Monto, ...(a.Descripcion ? { Descripcion: a.Descripcion } : {}), ...(a.esHoy ? {} : { Fecha: a.Fecha }), ...(a.TarjetaId ? { TarjetaId: a.TarjetaId } : {}) });
  }

  private async cambiar(usuario: Usuario, chat: number, Id: number, dto: Cambio, mensaje?: number): Promise<void> {
    this.exigirPermiso(usuario);
    const [t] = await this.uno(usuario, Id);
    const valido = transaccionParcialSchema.safeParse({
      ...dto,
      ...(dto.Monto && t.Monto < 0 ? { Monto: -dto.Monto } : {}), // una devolucion lo sigue siendo
      ...(dto.Fecha && t.Hora && dto.Fecha !== toDateInputValue(t.Fecha) ? { Hora: '' } : {}), // la hora era de otro dia
    });
    if (!valido.success) return this.enviar(chat, valido.error.issues[0].message);
    await this.transacciones.actualizar(usuario.Id, Id, valido.data);
    this.ultimo.set(chat, Id);
    this.events.emitir(usuario.Id, 'transacciones');
    return this.mostrar(usuario, chat, Id, { mensaje });
  }

  /** Sus ultimos movimientos como botones: para eliminar (x) o para corregir (v). `buscar`: "15.50" o "taxi" */
  private async elegirMovimiento(usuario: Usuario, chat: number, accion: 'x' | 'v', buscar: string): Promise<void> {
    this.exigirPermiso(usuario);
    const palabras = buscar.replace(/S\//g, ' ').split(/[^A-Z0-9.]+/).filter((p) => p && !/^(?:UN|UNO|EL|LA|LOS|LAS|MI|MIS|DE|ULTIMOS?|GASTOS?|INGRESOS?|MOVIMIENTOS?|REGISTROS?)$/.test(p));
    if (palabras.some((p) => /^TOD[OA]S?$/.test(p))) return this.enviar(chat, 'Por seguridad, aquí se elimina o corrige de uno en uno.');
    const todos = recientes(await this.transacciones.listar(usuario.Id, {}));
    const suyos = todos.filter((t) => palabras.every((p) => (/^[\d.]+$/.test(p) && Math.abs(t.Monto) === Number(p)) || plano(`${t.Descripcion ?? ''} ${t.categoria.Nombre}`).includes(p))).slice(0, ULTIMOS);
    if (!suyos.length) return this.enviar(chat, palabras.length ? 'No encontré ningún movimiento así.' : 'Aún no hay movimientos registrados.');
    return this.enviar(chat, accion === 'x' ? '🗑 ¿Cuál quiere eliminar?' : '✏️ ¿Cuál quiere corregir?', { reply_markup: { inline_keyboard: enFilas(suyos.map((t) => ({ text: linea(t).slice(2, 62), callback_data: `${accion}:${t.Id}` })), 1) } });
  }

  /** El movimiento con botones para corregirlo. `mensaje`: el que se reemplaza; `preguntar`: no dijo con que pago */
  private async mostrar(usuario: Usuario, chat: number, Id: number, { mensaje, preguntar, titulo }: { mensaje?: number; preguntar?: boolean; titulo?: string } = {}): Promise<void> {
    const [t, tarjeta] = await this.uno(usuario, Id);
    const ingreso = t.categoria.Tipo === 'I';
    const medios = preguntar ? await this.medios(usuario, Id) : [];
    const pregunta = medios.length > 1;
    const dia = toDateInputValue(t.Fecha);
    const gastos = ingreso ? [] : (await this.movimientos(usuario)).lista.filter((x) => x.categoria.Tipo === 'G').map((x) => ({ Monto: x.Monto, Fecha: toDateInputValue(x.Fecha) }));
    const gastado = (desde: string) => gastos.reduce((s, x) => s + (x.Fecha.startsWith(desde) ? x.Monto : 0), 0);
    const delDia = gastado(dia);
    // El limite del plan es el del mes en curso
    const mes = toDateInputValue(new Date()).slice(0, 7);
    const limite = !ingreso && dia.startsWith(mes) ? limiteGasto(await this.usuarios.planMensual(usuario.Id)) : null;
    const exceso = limite === null ? 0 : gastado(mes) - limite;
    const texto = [
      titulo ?? `✅ ${ingreso ? 'Ingreso' : 'Gasto'} anotado`, `<b>${formatMoney(t.Monto)}</b>${[t.Descripcion, t.Motivo].map((x) => (x ? ` · ${esc(x)}` : '')).join('')}`,
      esc([t.categoria.Nombre, `${formatDate(t.Fecha)}${t.Hora ? `, ${formatHora(t.Hora)}` : ''}`, tarjeta && conIcono(tarjeta)].filter(Boolean).join(' · ')),
      !ingreso && `\nGastado ese día: <b>${formatMoney(delDia)}</b>`, exceso > 0 && `⚠️ Ya pasó su límite del mes por <b>${formatMoney(exceso)}</b>`, pregunta && '\n<b>¿Con qué pagó?</b>',
    ].filter(Boolean).join('\n');
    const fin = [{ text: '✏️ Corregir', callback_data: `e:${Id}` }, { text: '🗑 Eliminar', callback_data: `x:${Id}` }];
    const botones = pregunta ? enFilas(medios) : [[{ text: 'Categoría', callback_data: `c:${Id}` }, ...(ingreso ? [] : [{ text: 'Con qué pagó', callback_data: `t:${Id}` }])]];
    await this.enviar(chat, texto, { reply_markup: { inline_keyboard: [...botones, fin] } }, mensaje);
  }

  /** Sus tarjetas y billeteras, y efectivo (0) */
  private async medios(usuario: Usuario, Id: number): Promise<Boton[]> {
    return [...(await this.tarjetas.listar(usuario.Id)).map((t) => ({ text: conIcono(t), callback_data: `T:${Id}:${t.Id}` })), { text: '💵 Efectivo', callback_data: `T:${Id}:0` }];
  }

  private async uno(usuario: Usuario, Id: number): Promise<[Transaccion, Tarjeta | undefined]> {
    // El listado trae ademas la hora y la tarjeta, y solo lo de esta persona
    const t = (await this.transacciones.listar(usuario.Id, {})).find((x) => x.Id === Id);
    if (!t) throw new HttpException('Ese movimiento ya no existe.', 404);
    return [t, t.TarjetaId ? (await this.tarjetas.listar(usuario.Id)).find((x) => x.Id === t.TarjetaId) : undefined];
  }

  /**
   * v ver, c categorias, t tarjetas, e que corregir, M/D/F monto, descripcion o fecha, x eliminar;
   * C y T guardan lo elegido, X elimina; k en que fue lo que se esta anotando. Repetir un toque deja todo igual.
   */
  private async alTocar(usuario: Usuario, chat: number, { data, message }: NonNullable<Actualizacion['callback_query']>): Promise<void> {
    const rel = /^r:(\d)(?::(.*))?$/.exec(data ?? '');
    const abs = /^([pql]):(\d{4})(\d\d)(\d\d):(\d{4})(\d\d)(\d\d):(.*)$/.exec(data ?? '');
    if (message && (rel || abs)) {
      const pedido = rel && PERIODOS[Number(rel[1])]?.[1];
      const p = abs ? periodoDe(`${abs[2]}-${abs[3]}-${abs[4]}`, `${abs[5]}-${abs[6]}-${abs[7]}`) : pedido && leerPeriodo(pedido, new Date());
      if (!p) return;
      if (abs?.[1] === 'p') return this.pdf(usuario, chat, p, abs[8]);
      return this.enviar(chat, ...(abs?.[1] === 'l' ? await this.porTarjeta(usuario, p) : await this.reporte(usuario, p, (abs ? abs[8] : rel?.[2]) ?? '')), message.message_id);
    }
    const g = /^g:([tcnxXzio]):(\d{1,9})$/.exec(data ?? '');
    if (message && g) return this.tocarPago(usuario, chat, g[1], Number(g[2]), message.message_id);
    const igual = /^i:(\d{1,9}):(\d{1,9})$/.exec(data ?? '');
    if (message && igual) {
      this.esperas.delete(chat);
      return this.resolver(usuario, chat, Number(igual[1]), Number(igual[2]), message.message_id);
    }
    const m = /^([ctevxXCTMDFk]):(\d{1,9})(?::(\d{1,9}))?$/.exec(data ?? '');
    if (!m || !message) return;
    const [accion, Id, valor] = [m[1], Number(m[2]), Number(m[3])];
    const mensaje = message.message_id;
    const espera = this.esperas.get(chat);
    this.esperas.delete(chat); // lo que toca ahora reemplaza a la pregunta anterior
    if (accion === 'k') {
      if (espera?.que !== 'detalle') return this.enviar(chat, 'Eso ya quedó atrás. Para anotar otro, dígame: <b>gasté 15 en almuerzo</b>');
      const elegida = await this.categorias.obtener(Id);
      return this.registrar(usuario, chat, `${espera.texto} ${elegida.Nombre}`, new Date(espera.desde), { elegida, mensaje });
    }
    if (accion === 'v') return this.mostrar(usuario, chat, Id, { mensaje });
    this.exigirPermiso(usuario);
    const [t] = await this.uno(usuario, Id);
    const resumen = esc(linea(t).slice(2));
    const elegir = (texto: string, botones: Boton[]) => this.enviar(chat, `${resumen}\n\n${texto}`, { reply_markup: { inline_keyboard: [...enFilas(botones), [{ text: 'Volver', callback_data: `v:${Id}` }]] } }, mensaje);
    const boton = (text: string, a: string) => ({ text, callback_data: `${a}:${Id}` });
    if (accion === 'c') return elegir('Elija la categoría', (await this.categorias.listar(t.categoria.Tipo)).map((c) => ({ text: c.Nombre, callback_data: `C:${Id}:${c.Id}` })));
    if (accion === 't') return elegir('¿Con qué pagó?', await this.medios(usuario, Id));
    if (accion === 'e') return elegir('¿Qué quiere corregir?', [boton('Monto', 'M'), boton('En qué fue', 'D'), boton('Fecha', 'F'), boton('Categoría', 'c'), ...(t.categoria.Tipo === 'G' ? [boton('Con qué pagó', 't')] : [])]);
    if (accion === 'x') return elegir('¿Eliminar este movimiento? No se puede recuperar.', [boton('Sí, eliminar', 'X')]);
    if (accion === 'M' || accion === 'D' || accion === 'F') {
      this.esperas.set(chat, { que: accion, Id, desde: Date.now() });
      return elegir(accion === 'M' ? 'Escriba el monto correcto, por ejemplo: <b>18.50</b>' : accion === 'D' ? 'Escriba en qué fue' : 'Escriba la fecha: <b>hoy</b>, <b>ayer</b> o <b>28/12</b>', []);
    }
    if (accion === 'X') {
      await this.transacciones.eliminar(usuario.Id, Id);
      if (this.ultimo.get(chat) === Id) this.ultimo.delete(chat);
      this.events.emitir(usuario.Id, 'transacciones');
      return this.enviar(chat, `🗑 Eliminado: ${resumen}`, {}, mensaje);
    }
    if (m[3] === undefined) return;
    if (accion === 'C' && (await this.categorias.obtener(valor)).Tipo !== t.categoria.Tipo) return; // un gasto no pasa a ingreso
    return this.cambiar(usuario, chat, Id, accion === 'C' ? { CategoriaId: valor } : { TarjetaId: valor || null }, mensaje);
  }

  // ---------------------------------------------------------------- Reportes

  /** Como en la pantalla: lo enviado a su propio nombre no es gasto ni ingreso */
  private async movimientos(usuario: Usuario): Promise<{ lista: Transaccion[]; tarjetas: Tarjeta[] }> {
    const [todas, tarjetas] = await Promise.all([this.transacciones.listar(usuario.Id, {}), this.tarjetas.listar(usuario.Id)]);
    return { lista: separarPropios(todas, usuario.Nombre, tarjetas).resto, tarjetas };
  }

  /** El mismo reporte de la web, escrito. `codigo`: que parte (ver codigoDe) */
  private async reporte(usuario: Usuario, p: Periodo, codigo: string, hoy = new Date()): Promise<[string, object]> {
    const [{ lista, tarjetas }, categorias] = await Promise.all([this.movimientos(usuario), this.categorias.listar()]);
    const tarjeta = tarjetas.find((t) => `t${t.Id}` === codigo);
    const ciclo = this.cicloVisto(tarjeta, p, hoy);
    const { nombre, partes } = this.suyos(lista, codigo, categorias, tarjetas, ciclo);
    const r = armarReporte(partes, tarjetas, p.desde, p.hasta);
    const previo = ciclo ? cicloDe(tarjeta!, diaAntes(ciclo.desde), hoy)! : null;
    const antes = armarReporte(partes, [], ...(previo ? [previo.desde, previo.hasta] as const : periodoAnterior(p.desde, p.hasta, toDateInputValue(hoy))));
    // Un periodo a medias no se compara con uno entero
    const cambio = ciclo?.abierto ? null : variacion(r.gastos, antes.gastos);
    const suyos = recientes(partes.filter((t) => enPeriodo(t.Fecha, p)));
    const renglones = ciclo
      ? [`${iconoDe(tarjeta!)} <b>${esc(nombre!)}</b>`, `🗓 Del ${formatDate(ciclo.desde)} al ${formatDate(ciclo.hasta)}`, ...(ciclo.vence ? [`📅 Se paga hasta el ${formatDate(ciclo.vence)}`] : []), '']
      : [`📊 <b>${esc(`${p.nombre}${nombre ? ` · ${nombre}` : ''}`)}</b>`, ''];
    if (!suyos.length) renglones.push(codigo.startsWith('x') ? 'No encontré nada con ese nombre 🔍' : 'No hay movimientos registrados.');
    const hayGastos = suyos.some((t) => t.categoria.Tipo === 'G');
    if (hayGastos) renglones.push(`💸 Gastó: <b>${formatMoney(r.gastos)}</b>`);
    if (ciclo) {
      const { pagos } = await this.pagado(usuario, lista, tarjetas, hoy);
      const pago = porPagar(tarjeta!, partes, hoy, tarjeta!.Cierres, (v) => pagos[clavePago(tarjeta!.Id, v)]);
      const cuotas = [pago?.proximo, pago?.siguiente].find((x) => x && toDateInputValue(x.cierre) === ciclo.hasta)?.cuotas ?? [];
      if (cuotas.length) renglones.push(`🧩 Cuotas que faltan cargar: <b>${formatMoney(cuotas.reduce((s, c) => s + c.Monto, 0))}</b>`);
      if (!ciclo.abierto) renglones.push('El monto exacto está en su estado de cuenta, en la web.');
    }
    if (r.ingresos) renglones.push(`💰 Recibió: <b>${formatMoney(r.ingresos)}</b>`);
    if (hayGastos && r.ingresos) renglones.push(`⚖️ Diferencia: <b>${formatMoney(r.balance)}</b>`);
    if (hayGastos && cambio) renglones.push(`${cambio > 0 ? '📈' : '📉'} ${Math.abs(cambio)} % ${cambio > 0 ? 'más' : 'menos'} que el periodo anterior`);
    const grupos = (titulo: string, g: { nombre: string; total: number }[]) => renglones.push('', `<b>${titulo}</b>`,
      ...g.slice(0, GRUPOS).map((x) => `• ${esc(x.nombre)}: ${formatMoney(x.total)}${r.gastos > 0 && x.total > 0 ? ` (${Math.round((x.total / r.gastos) * 100)} %)` : ''}`), ...(g.length > GRUPOS ? [`y ${g.length - GRUPOS} más`] : []));
    const deTarjeta = /^[te]/.test(codigo);
    if (hayGastos && (!codigo || deTarjeta)) grupos('🏷 En qué se fue', r.categorias);
    if (hayGastos && !codigo) grupos('💳 Con qué pagó', r.medios.map((m) => ({ ...m, nombre: conAlias(m.nombre, tarjetas) })));
    if (codigo && suyos.length) renglones.push('', '<b>🧾 Movimientos</b>', ...suyos.slice(0, GRUPOS).map((t) => esc(linea(t))), ...(suyos.length > GRUPOS ? [`y ${suyos.length - GRUPOS} más`] : []));

    const absoluto = (accion: 'p' | 'q' | 'l', c = codigo, de: Periodo = p) => `${accion}:${de.desde.replaceAll('-', '')}:${de.hasta.replaceAll('-', '')}:${c}`;
    const i = tarjetas.findIndex((t) => t === tarjeta);
    const siguiente = i >= 0 && tarjetas.length > 1 ? tarjetas[(i + 1) % tarjetas.length] : null;
    const botones: Boton[][] = [
      [...(suyos.length ? [{ text: '📄 PDF', callback_data: absoluto('p') }] : []), ...(siguiente ? [{ text: `➡️ ${conIcono(siguiente)}`, callback_data: absoluto('q', `t${siguiente.Id}`, tarjeta && cicloDe(tarjeta, hoy, hoy) && !ciclo ? p : this.periodoPara(siguiente, p, hoy, !!ciclo)) }] : codigo || !tarjetas.length ? [] : [{ text: '💳 Por tarjeta', callback_data: absoluto('l', '') }])],
      ...(ciclo ? [
        [{ text: '◀️ Periodo anterior', callback_data: absoluto('q', codigo, previo!) }, ...(ciclo.hasta < cicloDe(tarjeta!, hoy, hoy)!.hasta ? [{ text: 'Siguiente ▶️', callback_data: absoluto('q', codigo, cicloDe(tarjeta!, diaDespues(ciclo.hasta), hoy)!) }] : [])],
        [{ text: '🗓 Ver por mes', callback_data: `r:2:${codigo}` }],
      ] : enFilas(PERIODOS.map(([text], n) => ({ text, callback_data: `r:${n}:${codigo}` })))),
      ...(!ciclo && tarjeta && cicloDe(tarjeta, hoy, hoy) ? [[{ text: '💳 De cierre a cierre', callback_data: absoluto('q', codigo, this.periodoPara(tarjeta, p, hoy, true)) }]] : []),
      ...(codigo ? [[{ text: '↩️ Ver todo', callback_data: ciclo ? 'r:2:' : absoluto('q', '') }]] : []),
    ].filter((f) => f.length);
    return [renglones.join('\n'), { reply_markup: { inline_keyboard: botones } }];
  }

  /** Si lo que se mira es justo un periodo de esa tarjeta de credito */
  private cicloVisto(t: Tarjeta | undefined, p: Periodo, hoy: Date): Ciclo | null {
    const c = t ? cicloDe(t, parseDate(p.hasta), hoy) : null;
    return c && c.desde === p.desde && c.hasta === p.hasta ? c : null;
  }

  /** Al pasar a otra tarjeta: las de credito van de cierre a cierre y las demas por mes. Un dia o una semana se quedan igual, salvo que se pida `siempre`. */
  private periodoPara(t: Tarjeta, p: Periodo, hoy: Date, siempre = false): Periodo {
    const [a, b] = [parseDate(p.desde), parseDate(p.hasta)];
    const entero = a.getDate() === 1 && +b === +new Date(a.getFullYear(), a.getMonth() + 1, 0);
    if (!siempre && !entero) return p;
    const deHoy = enPeriodo(hoy, p);
    const f = deHoy ? hoy : new Date(b.getFullYear(), b.getMonth(), 1);
    return cicloDe(t, f, hoy) ?? periodoDe(toDateInputValue(new Date(f.getFullYear(), f.getMonth(), 1)), toDateInputValue(new Date(f.getFullYear(), f.getMonth() + 1, 0)));
  }

  /** Los movimientos de esa parte. En el periodo de una tarjeta, los mismos que suma la web: con su billetera vinculada y sin sus pagos */
  private suyos(lista: Transaccion[], codigo: string, categorias: Categoria[], tarjetas: Tarjeta[], ciclo: Ciclo | null): { nombre?: string; partes: Transaccion[] } {
    const { nombre, filtro } = this.parte(codigo, categorias, tarjetas);
    if (!ciclo) return { nombre, partes: lista.filter(filtro) };
    return { nombre, partes: conBilleteras(Number(codigo.slice(1)), tarjetas, lista).filter((t) => filtro(t) && !esPagoTarjeta(t.Descripcion)) };
  }

  /** Cada tarjeta con lo gastado en su periodo, para abrir su reporte una por una */
  private async porTarjeta(usuario: Usuario, p: Periodo, hoy = new Date()): Promise<[string, object]> {
    const { lista, tarjetas } = await this.movimientos(usuario);
    const boton = (nombre: string, id: number | null) => {
      const t = tarjetas.find((x) => x.Id === id);
      const suyo = t ? this.periodoPara(t, p, hoy) : p;
      const codigo = id === null ? 'e' : `t${id}`;
      const gastado = this.suyos(lista, codigo, [], tarjetas, this.cicloVisto(t, suyo, hoy)).partes.reduce((s, x) => s + (x.categoria.Tipo === 'G' && enPeriodo(x.Fecha, suyo) ? x.Monto : 0), 0);
      return { text: `${nombre} · ${formatMoney(gastado)}`, callback_data: `q:${suyo.desde.replaceAll('-', '')}:${suyo.hasta.replaceAll('-', '')}:${codigo}` };
    };
    const nota = tarjetas.some((t) => this.cicloVisto(t, this.periodoPara(t, p, hoy), hoy)) ? '\nLas de crédito van de cierre a cierre.' : '';
    return [`💳 <b>${esc(p.nombre)}</b>${nota}\n\n¿De cuál quiere el reporte?`, { reply_markup: { inline_keyboard: enFilas([...tarjetas.map((t) => boton(conIcono(t), t.Id)), boton('💵 Efectivo', null)], 1) } }];
  }

  /** El PDF de la web, solo con lo de esta persona */
  private async pdf(usuario: Usuario, chat: number, p: Periodo, codigo: string, hoy = new Date()): Promise<void> {
    const [{ lista, tarjetas }, categorias] = await Promise.all([this.movimientos(usuario), this.categorias.listar()]);
    const ciclo = this.cicloVisto(tarjetas.find((t) => `t${t.Id}` === codigo), p, hoy);
    const { nombre, partes } = this.suyos(lista, codigo, categorias, tarjetas, ciclo);
    const r = armarReporte(partes, tarjetas, p.desde, p.hasta);
    const titulo = esc(`${p.nombre}${nombre ? ` · ${nombre}` : ''}`);
    if (!r.filas.length) return this.enviar(chat, `📄 <b>${titulo}</b>\n\nNo hay movimientos para poner en el PDF.`);
    await this.api.llamar('sendChatAction', { chat_id: chat, action: 'upload_document' }).catch(() => undefined);
    const archivo = crearPdf(r, usuario.Nombre, IMAGENES, nombre);
    const mandar = () => this.api.enviarPdf(chat, archivo, `finanzas_${p.desde}_a_${p.hasta}.pdf`, `📄 <b>${titulo}</b>\n💸 Gastó: <b>${formatMoney(r.gastos)}</b>${r.ingresos ? `\n💰 Recibió: <b>${formatMoney(r.ingresos)}</b>` : ''}${ciclo?.vence ? `\n📅 Se paga hasta el ${formatDate(ciclo.vence)}` : ''}`);
    await mandar().catch(async (e) => {
      if (!(e instanceof ErrorTelegram) || e.codigo !== 0) throw e;
      await pausa(REINTENTO);
      await mandar();
    });
  }

  /** Que parte pidio, corto para que quepa en un boton: t3 tarjeta, e efectivo, c5 categoria, xTAXI lo que diga la descripcion; '' todo */
  private codigoDe(tema: string, lista: Transaccion[], categorias: Categoria[], tarjetas: Tarjeta[]): string {
    if (!tema) return '';
    if (tema === 'EFECTIVO') return 'e';
    const tarjeta = medioEscrito(tema, tarjetas);
    if (tarjeta) return `t${tarjeta}`;
    const exacta = categorias.find((c) => plano(c.Nombre) === tema);
    if (exacta) return `c${exacta.Id}`;
    const texto = `x${tema.slice(0, 40)}`;
    const parecida = lista.some(this.parte(texto, categorias, tarjetas).filtro) ? undefined : categoriaDeMotivo(tema, categorias) ?? (/^COMIDAS?$/.test(tema) ? categorias.find((c) => plano(c.Nombre) === 'ALIMENTACION') : undefined);
    return parecida ? `c${parecida.Id}` : texto;
  }

  private parte(codigo: string, categorias: Categoria[], tarjetas: Tarjeta[]): { nombre?: string; filtro: (t: Transaccion) => boolean } {
    const [tipo, valor] = [codigo[0], codigo.slice(1)];
    if (!tipo) return { filtro: () => true };
    if (tipo === 'e') return { nombre: 'Efectivo o sin tarjeta', filtro: (t) => !t.TarjetaId && t.categoria.Tipo === 'G' };
    if (tipo === 't') { const t = tarjetas.find((x) => x.Id === Number(valor)); return { nombre: t ? nombreDe(t) : 'Tarjeta', filtro: (x) => !!t && x.TarjetaId === t.Id }; }
    if (tipo === 'c') return { nombre: categorias.find((c) => c.Id === Number(valor))?.Nombre ?? 'Categoría', filtro: (t) => t.CategoriaId === Number(valor) };
    return { nombre: `«${valor.toLowerCase()}»`, filtro: (t) => { const suyo = plano(`${t.Descripcion ?? ''} ${t.Motivo ?? ''}`); return valor.split(' ').every((w) => suyo.includes(w)); } };
  }

  /** De lo que escribio: el reporte, la lista de tarjetas o el PDF */
  private async pedirReporte(usuario: Usuario, chat: number, p: Periodo, texto: string, hoy: Date): Promise<void> {
    if (/\b(?:TARJETAS|(?:POR|CADA|UNA) TARJETA)\b/.test(plano(texto))) return this.enviar(chat, ...(await this.porTarjeta(usuario, p, hoy)));
    const [{ lista, tarjetas }, categorias] = await Promise.all([this.movimientos(usuario), this.categorias.listar()]);
    const t = plano(texto);
    const tema = temaDe(texto);
    const porNumero = tema ? undefined : tarjetas.find((x) => x.Ultimos4 && new RegExp(`(?<!/)\\b${x.Ultimos4}\\b`).test(t)); // "la tarjeta 2222"
    const codigo = porNumero ? `t${porNumero.Id}` : this.codigoDe(tema, lista.filter((x) => enPeriodo(x.Fecha, p)), categorias, tarjetas);
    const tarjeta = tarjetas.find((x) => `t${x.Id}` === codigo);
    const actual = tarjeta ? cicloDe(tarjeta, hoy, hoy) : null;
    const pideCierre = /\b(?:CIERRE|PERIODO|ESTADO DE CUENTA)\b/.test(t);
    let suyo = p;
    // Una de credito va de cierre a cierre, salvo que haya pedido un mes o un dia
    if (tarjeta && actual && (p.suelto || pideCierre)) {
      const mismoMes = p.desde.slice(5, 7) === actual.hasta.slice(5, 7) && !/\b20\d\d\b/.test(t);
      if (p.suelto) suyo = /ANTERIOR|PASAD|ULTIMO|ESTADO DE CUENTA/.test(t) ? cicloDe(tarjeta, diaAntes(actual.desde), hoy)! : actual;
      else suyo = mismoMes ? actual : cicloDe(tarjeta, parseDate(p.desde), hoy)!;
    }
    if (/\bPDF\b/.test(t)) return this.pdf(usuario, chat, suyo, codigo, hoy);
    return this.enviar(chat, ...(await this.reporte(usuario, suyo, codigo, hoy)));
  }

  /** Lo que puede gastar segun el limite de su plan */
  private async queda(usuario: Usuario, hoy: Date): Promise<string> {
    const [{ lista }, plan] = await Promise.all([this.movimientos(usuario), this.usuarios.planMensual(usuario.Id, hoy)]);
    const mes = leerPeriodo('mes', hoy)!;
    const gastado = lista.reduce((s, t) => s + (t.categoria.Tipo === 'G' && enPeriodo(t.Fecha, mes) ? t.Monto : 0), 0);
    const limite = limiteGasto(plan);
    if (limite === null) return `Este mes ya gastó <b>${formatMoney(gastado)}</b>.\n\nPara decirle cuánto le queda, ponga su límite en la app: Mi perfil, Plan mensual.`;
    const dias = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate() - hoy.getDate() + 1;
    const resto = limite - gastado;
    return resto > 0
      ? `Le quedan <b>${formatMoney(resto)}</b> para este mes.\n\nSu límite: ${formatMoney(limite)}\nYa gastó: ${formatMoney(gastado)}${dias > 1 ? `\nSon ${formatMoney(resto / dias)} por día` : ''}`
      : `⚠️ Ya pasó su límite por <b>${formatMoney(-resto)}</b>.\n\nSu límite: ${formatMoney(limite)}\nYa gastó: ${formatMoney(gastado)}`;
  }

  private async misTarjetas(usuario: Usuario, hoy: Date): Promise<string> {
    const { lista, tarjetas } = await this.movimientos(usuario);
    if (!tarjetas.length) return 'Aún no tiene tarjetas. Agréguelas en la app, en Wallet.';
    const mes = leerPeriodo('mes', hoy)!;
    const gastos = lista.filter((t) => t.categoria.Tipo === 'G' && enPeriodo(t.Fecha, mes));
    // Lo que debe se ve en la app: depende de los estados de cuenta que importo ahi
    return ['💳 <b>Sus tarjetas</b>', ...tarjetas.map((t) => {
      const c = cicloDe(t, hoy, hoy);
      const gastado = c ? this.suyos(lista, `t${t.Id}`, [], tarjetas, c).partes.reduce((s, g) => s + (g.categoria.Tipo === 'G' && enPeriodo(g.Fecha, c) ? g.Monto : 0), 0) : gastos.reduce((s, g) => s + (g.TarjetaId === t.Id ? g.Monto : 0), 0);
      return [
      `\n<b>${esc(conIcono(t))}</b> · ${TIPOS[t.Tipo]}`,
      `Gastado ${c ? 'en su periodo actual' : 'este mes'}: ${formatMoney(gastado)}`,
      t.Tipo === 'C' && t.DiaCorte && `Próximo cierre: ${formatDate(proximoDia(t.DiaCorte, hoy))}`,
      t.Tipo === 'C' && t.DiaPago && `Próximo día de pago: ${formatDate(proximoDia(t.DiaPago, hoy))}`,
      ].filter(Boolean).join('\n');
    })].join('\n');
  }

  private async ultimos(usuario: Usuario): Promise<string> {
    const { lista } = await this.movimientos(usuario);
    const ultimos = recientes(lista).slice(0, ULTIMOS);
    return ultimos.length ? ['🧾 <b>Lo último que anotó</b>', '', ...ultimos.map((t) => esc(linea(t))), '', 'Si algo está mal, toque ✏️ Corregir o 🗑 Eliminar.'].join('\n') : 'Aún no hay movimientos registrados.';
  }

  private async enviar(chat_id: number, text: string, extra: object = {}, message_id?: number): Promise<void> {
    const datos = { chat_id, text, parse_mode: 'HTML', ...extra };
    const llamar = () => (message_id ? this.api.llamar('editMessageText', { ...datos, message_id }) : this.api.llamar('sendMessage', datos));
    try {
      await llamar();
    } catch (e) {
      if (!(e instanceof ErrorTelegram)) throw e;
      if (e.codigo === 0) { await pausa(REINTENTO); await llamar(); return; } // se fue la conexion un momento
      if (e.codigo === 429 && e.espera <= 30) { await pausa(e.espera * 1000); await llamar(); return; }
      if (e.codigo !== 400 || !message_id) throw e;
      if (e.sinCambios) return; // toco dos veces el mismo boton
      await this.api.llamar('sendMessage', datos); // Telegram ya no deja cambiar un mensaje tan antiguo
    }
  }
}

const linea = (t: Transaccion) => `• ${formatDate(t.Fecha)} · ${t.categoria.Tipo === 'I' ? '+' : ''}${formatMoney(t.Monto)} · ${t.Descripcion || t.categoria.Nombre}`;

/** Del mas nuevo al mas antiguo */
function recientes(lista: Transaccion[]): Transaccion[] {
  const orden = (t: Transaccion) => `${toDateInputValue(t.Fecha)} ${t.Hora ?? ''}`;
  return [...lista].sort((a, b) => orden(b).localeCompare(orden(a)) || b.Id - a.Id);
}
