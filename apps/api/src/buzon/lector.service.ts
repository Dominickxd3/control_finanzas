import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ImapFlow, type ImapFlowOptions } from 'imapflow';
import { simpleParser } from 'mailparser';
import { aMensaje, type Mensaje } from './mensaje';

const DIAS = 30;
const INTENTOS = 4;
const MAXIMO = 512 * 1024;
/** Muchos correos adjuntos en uno: Gmail admite 25 MB, que al viajar ocupan un tercio mas */
const MAXIMO_ADJUNTOS = 36 * 1024 * 1024;

const ESPERA_MIN = 5_000;
const ESPERA_MAX = 10 * 60_000;

type Usar = (m: Mensaje) => Promise<void>;
type Completo = (m: Mensaje) => Promise<boolean>;

/** Lee el buzon por IMAP, sin borrar ni marcar nada. */
@Injectable()
export class LectorService {
  constructor(private readonly config: ConfigService) {}

  /** BUZON_* o, si no estan, el mismo Gmail que envia los avisos (SMTP_*) */
  private get cuenta(): { user: string; pass: string } | null {
    const dato = (clave: string) => this.config.get<string>(clave)?.trim() ?? '';
    const propia = !!dato('BUZON_USER') || !!dato('BUZON_PASSWORD');
    if (!propia && dato('SMTP_HOST') !== 'smtp.gmail.com') return null;
    const [user, pass] = propia ? [dato('BUZON_USER'), dato('BUZON_PASSWORD')] : [dato('SMTP_USER'), dato('SMTP_PASSWORD')];
    // Google muestra la contrasena de aplicacion en grupos de cuatro
    return user.includes('@') && pass ? { user, pass: pass.replace(/\s+/g, '') } : null;
  }

  get buzon(): string {
    return this.cuenta?.user ?? '';
  }

  protected cliente(opciones: Partial<ImapFlowOptions>): ImapFlow {
    const cliente = new ImapFlow({
      host: this.config.get<string>('BUZON_HOST')?.trim() || 'imap.gmail.com', port: 993, secure: true, logger: false,
      auth: this.cuenta!,
      connectionTimeout: 10_000, greetingTimeout: 10_000, ...opciones,
    });
    cliente.on('error', () => {}); // el fallo llega por la promesa de cada orden o por 'close'
    return cliente;
  }

  /**
   * Deja una conexion abierta para que el servidor de correo avise en cuanto entra algo (IMAP IDLE).
   * Tambien avisa al reconectar, por lo que llego mientras tanto. Devuelve como apagarla.
   */
  vigilar(alLlegar: () => void): () => void {
    let actual: ImapFlow | null = null;
    let reloj: NodeJS.Timeout | undefined;
    let espera = ESPERA_MIN;
    const conectar = async () => {
      const c = (actual = this.cliente({ maxIdleTime: 4 * 60_000, socketTimeout: 6 * 60_000 }));
      const caido = () => {
        if (actual !== c) return; // ya se atendio, o se apago
        actual = null;
        c.close();
        reloj = setTimeout(() => void conectar(), espera).unref();
        espera = Math.min(espera * 2, ESPERA_MAX);
      };
      c.on('close', caido);
      c.on('exists', (e: { count: number; prevCount: number }) => { if (e.count > e.prevCount) alLlegar(); });
      try {
        await c.connect();
        await c.mailboxOpen('INBOX', { readOnly: true });
        espera = ESPERA_MIN;
        alLlegar();
        await c.idle();
      } catch {
        caido();
      }
    };
    void conectar();
    return () => {
      clearTimeout(reloj);
      const c = actual;
      actual = null;
      c?.close();
    };
  }

  /** Entrega cada correo reciente que no este en `vistos`. Se marca visto solo si `usar` termina bien. Uno grande se corta, salvo que `completo` lo pida entero. */
  async recorrer(vistos: Set<string>, usar: Usar, completo: Completo): Promise<void> {
    for (let intento = 1; ; intento++) {
      try {
        return await this.pasada(vistos, usar, completo);
      } catch (e) {
        // Gmail a veces deja colgada una conexion: se abre otra y sigue donde quedo. Lo demas no se arregla repitiendo
        const { code, message, authenticationFailed } = e as { code?: string; message?: string; authenticationFailed?: boolean };
        const corte = !authenticationFailed && /TIMEOUT|ECONN|EPIPE|NoConnection|EAI_AGAIN|timeout|connection/i.test(`${code} ${message}`);
        if (!corte || intento === INTENTOS) throw e;
      }
    }
  }

  protected async pasada(vistos: Set<string>, usar: Usar, completo: Completo): Promise<void> {
    const cliente = this.cliente({ socketTimeout: 12_000 });
    await cliente.connect();
    try {
      const caja = await cliente.mailboxOpen('INBOX', { readOnly: true });
      const uids = (await cliente.search({ since: new Date(Date.now() - DIAS * 86_400_000) }, { uid: true })) || [];
      for (const uid of uids) {
        const clave = `${caja.uidValidity}:${uid}`;
        if (vistos.has(clave)) continue;
        const crudo = await cliente.fetchOne(String(uid), { size: true, source: { maxLength: MAXIMO } }, { uid: true });
        if (crudo && crudo.source) {
          let m = aMensaje(await simpleParser(crudo.source));
          if ((crudo.size ?? 0) > MAXIMO && (crudo.size ?? 0) <= MAXIMO_ADJUNTOS && (await completo(m))) {
            const entero = await cliente.fetchOne(String(uid), { source: true }, { uid: true });
            if (entero && entero.source) m = aMensaje(await simpleParser(entero.source));
          }
          await usar(m);
        }
        vistos.add(clave);
      }
    } finally {
      await cliente.logout().catch(() => cliente.close());
    }
  }
}
