import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';

export type Correo = { para: string; asunto: string; texto: string; html: string };

/* Envio SMTP con las variables SMTP_* del .env. Sin ellas no se envia nada. */
@Injectable()
export class CorreoService {
  constructor(private readonly config: ConfigService) {}

  private leer(clave: string): string {
    return (this.config.get<string>(clave) ?? '').trim();
  }

  get disponible(): boolean {
    return !!this.leer('SMTP_HOST') && !!this.remitente;
  }

  private get remitente(): string {
    return this.leer('SMTP_FROM') || this.leer('SMTP_USER');
  }

  async enviar({ para, asunto, texto, html }: Correo): Promise<void> {
    const host = this.leer('SMTP_HOST');
    const port = Number(this.leer('SMTP_PORT') || 587);
    const user = this.leer('SMTP_USER');
    const transporte = createTransport({
      host,
      port,
      secure: port === 465,
      // Nunca enviar la clave ni montos sin cifrar, salvo a un servidor en este mismo equipo
      requireTLS: port !== 465 && !['localhost', '127.0.0.1'].includes(host),
      ...(user ? { auth: { user, pass: this.leer('SMTP_PASSWORD') } } : {}),
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
    try {
      await transporte.sendMail({
        from: { name: 'ControlFinanzas', address: this.remitente },
        to: { name: '', address: para },
        subject: asunto,
        text: texto,
        html,
      });
    } finally {
      transporte.close();
    }
  }
}
