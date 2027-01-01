import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { TelegramApi } from '../telegram/telegram.api';

type Contexto = { waId: string; fecha: number };
type Menu = { hasta: number; opciones: Map<string, string> };
const VENTANA = 24 * 60 * 60 * 1000;
export const ventanaAbierta = (fecha: number, ahora = Date.now()) =>
  Number.isFinite(fecha) && fecha <= ahora && ahora - fecha < VENTANA - 60_000;

/** Convierte el HTML simple del motor a texto de WhatsApp, sin interpretar HTML del usuario. */
export function textoWhatsapp(s: string): string {
  return s.replace(/<\/?b>/g, '*').replace(/<\/?i>/g, '_')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/Telegram/g, 'WhatsApp')
    .replace('y le aviso antes de que venzan', '')
    .replace(/⏰ \*Le aviso\* antes de que venza una tarjeta y si pasa su límite\./g, 'Los avisos automáticos están desactivados en WhatsApp.');
}

/** Adaptador del motor existente. Solo permite texto y documentos en respuesta a un mensaje reciente. */
export class WhatsappApi extends TelegramApi {
  private readonly contextos = new Map<number, Contexto>();
  private readonly menus = new Map<number, Menu>();
  constructor(private readonly cfg: ConfigService) { super(cfg); }
  get numero() { return this.cfg.get<string>('WHATSAPP_BOT_NUMBER')?.trim() ?? ''; }
  get phoneId() { return this.cfg.get<string>('WHATSAPP_PHONE_NUMBER_ID')?.trim() ?? ''; }
  get version() { return this.cfg.get<string>('WHATSAPP_API_VERSION')?.trim() ?? ''; }
  get businessId() { return this.cfg.get<string>('WHATSAPP_BUSINESS_ACCOUNT_ID')?.trim() ?? ''; }
  get appSecret() { return this.cfg.get<string>('WHATSAPP_APP_SECRET')?.trim() ?? ''; }
  get verifyToken() { return this.cfg.get<string>('WHATSAPP_VERIFY_TOKEN')?.trim() ?? ''; }
  override get disponible() {
    return this.cfg.get('WHATSAPP_ENABLED') === 'true' &&
      /^\d{8,15}$/.test(this.numero) && /^\d+$/.test(this.phoneId) &&
      /^\d+$/.test(this.businessId) && /^v\d+\.\d+$/.test(this.version) &&
      !!this.appSecret && !!this.verifyToken && !!this.cfg.get('WHATSAPP_ACCESS_TOKEN');
  }
  get envioPermitido() { return this.disponible && this.cfg.get('WHATSAPP_FREE_SERVICE_CONFIRMED') === 'true'; }
  abrir(sesion: number, waId: string, fecha: number) { this.contextos.set(sesion, { waId, fecha }); }
  cerrar(sesion: number) { this.contextos.delete(sesion); }
  limpiar(sesion: number) { this.cerrar(sesion); this.menus.delete(sesion); }
  tomarOpcion(sesion: number, texto: string) {
    const menu = this.menus.get(sesion);
    // Cualquier respuesta invalida las opciones previas; nunca ejecutar callbacks arbitrarios.
    this.menus.delete(sesion);
    return menu && menu.hasta > Date.now() ? menu.opciones.get(texto.trim().toUpperCase()) : undefined;
  }
  private contexto(sesion: number) {
    const c = this.contextos.get(sesion);
    if (!c || !this.envioPermitido || !ventanaAbierta(c.fecha)) throw new Error('Envío WhatsApp bloqueado');
    return c;
  }
  private async graph(ruta: 'messages' | 'media', body: object | FormData) {
    const res = await fetch(`https://graph.facebook.com/${this.version}/${this.phoneId}/${ruta}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.cfg.get<string>('WHATSAPP_ACCESS_TOKEN')}`,
        ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
      body: body instanceof FormData ? body : JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`WhatsApp HTTP ${res.status}`);
    return await res.json() as { id?: string };
  }
  async texto(sesion: number, body: string) {
    // WhatsApp admite 4096 caracteres; mantener los bloques dentro del límite.
    const chars = Array.from(body);
    for (let i = 0; i < chars.length; i += 3500) {
      const { waId } = this.contexto(sesion);
      await this.graph('messages', { messaging_product: 'whatsapp', to: waId,
        type: 'text', text: { body: chars.slice(i, i + 3500).join(''), preview_url: false } });
    }
  }
  override async llamar<T>(metodo: string, datos: object = {}): Promise<T> {
    if (metodo === 'sendChatAction' || metodo === 'answerCallbackQuery') return undefined as T;
    if (metodo !== 'sendMessage' && metodo !== 'editMessageText') throw new Error('Operación no permitida');
    const d = datos as { chat_id: number; text: string; reply_markup?: {
      inline_keyboard?: { text: string; callback_data: string }[][];
      keyboard?: { text: string }[][];
    } };
    let texto = textoWhatsapp(d.text);
    const botones = d.reply_markup?.inline_keyboard?.flat() ?? [];
    if (botones.length) {
      const opciones = new Map<string, string>();
      const prefijo = randomBytes(4).toString('hex').toUpperCase();
      const lineas = botones.map((b, i) => {
        const codigo = `OP-${prefijo}-${i + 1}`;
        opciones.set(codigo, b.callback_data);
        return `${codigo} · ${b.text}`;
      });
      this.menus.set(d.chat_id, { hasta: Date.now() + 10 * 60_000, opciones });
      texto += '\n\nResponda con el código de una opción:\n' + lineas.join('\n');
    } else if (d.reply_markup?.keyboard) {
      texto += '\n\nOpciones: ' + d.reply_markup.keyboard.flat().map(b => b.text).join(' · ');
    }
    await this.texto(d.chat_id, texto);
    return undefined as T;
  }
  override async enviarPdf(sesion: number, pdf: ArrayBuffer, nombre: string, caption: string) {
    this.contexto(sesion);
    const datos = new FormData();
    datos.set('messaging_product', 'whatsapp');
    datos.set('file', new Blob([pdf], { type: 'application/pdf' }), nombre);
    const { id } = await this.graph('media', datos);
    if (!id) throw new Error('WhatsApp no devolvió el identificador del PDF');
    const { waId } = this.contexto(sesion);
    await this.graph('messages', { messaging_product: 'whatsapp', to: waId, type: 'document',
      document: { id, filename: nombre, caption: textoWhatsapp(caption).slice(0, 1024) } });
  }
}
