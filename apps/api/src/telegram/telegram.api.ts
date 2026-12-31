import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type Boton = { text: string; callback_data: string };
export type Actualizacion = {
  update_id: number;
  message?: { date: number; text?: string; chat: { id: number; type: string } };
  edited_message?: { chat: { id: number; type: string } };
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number; type: string } } };
};

/** Lo que respondio Telegram. Nunca lleva la direccion: contiene la llave del bot. */
export class ErrorTelegram extends Error {
  constructor(readonly codigo: number, readonly espera = 0, readonly sinCambios = false) {
    super(`Telegram respondio ${codigo || 'sin conexion'}`);
  }
}

/** Llamadas a la API de bots de Telegram. */
@Injectable()
export class TelegramApi {
  constructor(private readonly config: ConfigService) {}

  private get llave(): string {
    return this.config.get<string>('TELEGRAM_BOT_TOKEN')?.trim() ?? '';
  }

  get disponible(): boolean {
    return /^\d+:[\w-]{30,}$/.test(this.llave);
  }

  /** Un archivo con un texto corto debajo */
  async enviarPdf(chat_id: number, pdf: ArrayBuffer, nombre: string, caption: string): Promise<void> {
    const datos = new FormData();
    datos.set('chat_id', String(chat_id));
    datos.set('caption', caption);
    datos.set('parse_mode', 'HTML');
    datos.set('document', new Blob([pdf], { type: 'application/pdf' }), nombre);
    await this.llamar('sendDocument', datos);
  }

  async llamar<T>(metodo: string, datos: object = {}, corte?: AbortSignal): Promise<T> {
    const limite = AbortSignal.timeout(70_000);
    let r: { ok: boolean; result: T; error_code?: number; description?: string; parameters?: { retry_after?: number } };
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.llave}/${metodo}`, {
        method: 'POST', ...(datos instanceof FormData ? { body: datos } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }),
        signal: corte ? AbortSignal.any([limite, corte]) : limite,
      });
      r = await res.json() as typeof r;
    } catch {
      throw new ErrorTelegram(0);
    }
    if (!r.ok) throw new ErrorTelegram(r.error_code ?? 0, r.parameters?.retry_after, /not modified/.test(r.description ?? ''));
    return r.result;
  }
}
