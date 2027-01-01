import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { TelegramService } from '../telegram/telegram.service';
import { UsuariosService } from '../usuarios/usuarios.service';
import { EventsService } from '../events/events.service';
import { WhatsappApi, ventanaAbierta } from './whatsapp.api';
import { numeroValido, type Mensaje } from './webhook';

type Vinculo = { Id: number; UsuarioId: number; WaId: string };
const hash = (codigo: string) => createHash('sha256').update(codigo).digest('hex');
const ERROR_BD = 'WhatsApp no disponible. Revise database/021_whatsapp.sql y la conexión.';
@Injectable()
export class WhatsappService {
  readonly api: WhatsappApi;
  private readonly motor: TelegramService;
  private readonly log = new Logger('WhatsApp');
  private readonly colas = new Map<string, Promise<unknown>>();
  private temporal = 0;
  constructor(config: ConfigService, private readonly db: DataSource, telegram: TelegramService,
    private readonly usuarios: UsuariosService, private readonly events: EventsService) {
    this.api = new WhatsappApi(config);
    this.motor = telegram.crearMotorExterno(this.api);
  }
  private async vinculo(waId: string): Promise<Vinculo | undefined> {
    const rows = await this.db.query('SELECT Id, UsuarioId, WaId FROM dbo.WhatsappVinculaciones WHERE WaId = @0', [waId]) as Vinculo[];
    return rows[0];
  }
  async estado(usuarioId: number) {
    let conectado = false; let error: string | null = null;
    try {
      const r = await this.db.query('SELECT Id FROM dbo.WhatsappVinculaciones WHERE UsuarioId = @0', [usuarioId]);
      conectado = r.length > 0;
    } catch { if (this.api.disponible) error = ERROR_BD; }
    return { Disponible: this.api.envioPermitido, Conectado: conectado, Bot: this.api.disponible ? this.api.numero : null, Error: error };
  }
  async enlace(usuarioId: number, telefono: unknown) {
    if (!this.api.envioPermitido) throw new ServiceUnavailableException('WhatsApp no está habilitado para respuestas de servicio.');
    const waId = typeof telefono === 'string' ? telefono.trim().replace(/^\+/, '') : '';
    if (!numeroValido(waId) || waId === this.api.numero) throw new BadRequestException('Ingrese su número personal con código de país, sin espacios.');
    const codigo = randomBytes(24).toString('base64url');
    try {
      await this.db.transaction('SERIALIZABLE', async m => {
        const actual = await m.query('SELECT Id FROM dbo.WhatsappVinculaciones WHERE UsuarioId = @0 OR WaId = @1', [usuarioId, waId]);
        if (actual.length) throw new ConflictException('Ya existe una vinculación. Desconéctela antes de continuar.');
        await m.query('DELETE FROM dbo.WhatsappCodigos WHERE UsuarioId = @0', [usuarioId]);
        await m.query('INSERT INTO dbo.WhatsappCodigos (UsuarioId, WaId, Hash, Vence) VALUES (@0,@1,@2,DATEADD(MINUTE,5,SYSUTCDATETIME()))', [usuarioId, waId, hash(codigo)]);
      });
    } catch (e) {
      if (e instanceof ConflictException) throw e;
      throw new ServiceUnavailableException(ERROR_BD);
    }
    return { Enlace: `https://wa.me/${this.api.numero}?text=${encodeURIComponent('VINCULAR ' + codigo)}` };
  }
  async desconectar(usuarioId: number) {
    try {
      const rows = await this.db.query('SELECT WaId FROM dbo.WhatsappVinculaciones WHERE UsuarioId = @0', [usuarioId]) as {WaId: string}[];
      const quitar = async () => {
        const eliminados = await this.db.transaction(async m => {
          await m.query('DELETE FROM dbo.WhatsappCodigos WHERE UsuarioId = @0', [usuarioId]);
          const [eliminados] = await m.query('DELETE FROM dbo.WhatsappVinculaciones OUTPUT deleted.Id WHERE UsuarioId = @0', [usuarioId]) as [{ Id: number }[], number];
          return eliminados;
        });
        for (const { Id } of eliminados) { this.motor.limpiarSesionExterna(Id); this.api.limpiar(Id); }
        this.events.emitir(usuarioId, 'whatsapp');
      };
      if (rows[0]) await this.enCola(rows[0].WaId, quitar); else await quitar();
      return { mensaje: 'WhatsApp desconectado' };
    } catch { throw new ServiceUnavailableException(ERROR_BD); }
  }
  private async conectar(waId: string, codigo: string): Promise<number | undefined> {
    return await this.db.transaction('SERIALIZABLE', async m => {
      const [rows] = await m.query('DELETE FROM dbo.WhatsappCodigos OUTPUT deleted.UsuarioId WHERE Hash = @0 AND WaId = @1 AND Vence > SYSUTCDATETIME()', [hash(codigo), waId]) as [{UsuarioId: number}[], number];
      const id = rows[0]?.UsuarioId;
      if (!id) return;
      const activos = await m.query("SELECT Id FROM dbo.Usuarios WHERE Id = @0 AND Estado = 'A'", [id]);
      const existente = await m.query('SELECT Id FROM dbo.WhatsappVinculaciones WHERE UsuarioId = @0 OR WaId = @1', [id, waId]);
      if (!activos.length || existente.length) return;
      await m.query('INSERT INTO dbo.WhatsappVinculaciones (UsuarioId, WaId) VALUES (@0,@1)', [id, waId]);
      return id;
    });
  }
  private async enCola<T>(waId: string, ejecutar: () => Promise<T>): Promise<T> {
    const anterior = this.colas.get(waId) ?? Promise.resolve();
    const actual = anterior.catch(() => undefined).then(ejecutar);
    this.colas.set(waId, actual);
    try { return await actual; }
    finally { if (this.colas.get(waId) === actual) this.colas.delete(waId); }
  }
  async recibir(m: Mensaje) {
    if (!this.api.envioPermitido || !ventanaAbierta(m.fecha)) return;
    await this.enCola(m.waId, async () => {
      if (!ventanaAbierta(m.fecha)) return;
      // At-most-once: reservar ANTES de cualquier escritura financiera; los reintentos
      // de Meta jamás vuelven a ejecutar una operación ya reclamada.
      const rows = await this.db.query(
        'INSERT INTO dbo.WhatsappMensajes (MensajeId) OUTPUT inserted.MensajeId SELECT @0 WHERE NOT EXISTS (SELECT 1 FROM dbo.WhatsappMensajes WITH (UPDLOCK,HOLDLOCK) WHERE MensajeId = @0)', [m.id]);
      if (!rows.length) return;
      try { await this.procesar(m); }
      catch { this.log.warn('No se completó un mensaje de WhatsApp. Revisar operación antes de reenviar.'); }
    });
  }
  private async procesar(m: Mensaje) {
    const vinculo = await this.vinculo(m.waId);
    // Un contexto temporal no tiene acceso a las sesiones financieras.
    const sesion = vinculo?.Id ?? --this.temporal;
    this.api.abrir(sesion, m.waId, m.fecha);
    try {
      const codigo = /^VINCULAR ([A-Za-z0-9_-]{32})$/.exec(m.texto?.trim() ?? '');
      if (codigo) {
        if (vinculo) { await this.api.texto(sesion, 'Este número ya está conectado. Desconéctelo desde su perfil si desea cambiarlo.'); return; }
        const id = await this.conectar(m.waId, codigo[1]);
        if (id) {
          this.events.emitir(id, 'whatsapp');
          await this.api.texto(sesion, 'WhatsApp conectado a FinanzasDon. Escriba «gasté 15 en almuerzo» o «ayuda».');
        } else await this.api.texto(sesion, 'Código vencido o inválido para este número. Genere otro en Mi perfil → Conexiones.');
        return;
      }
      const usuario = vinculo && await this.usuarios.findById(vinculo.UsuarioId);
      if (!usuario || usuario.Estado !== 'A' || usuario.Bloqueados?.split(',').includes('whatsapp')) {
        await this.api.texto(sesion, 'Para utilizar FinanzasDon, conecte su WhatsApp desde Mi perfil → Conexiones.');
        return;
      }
      if (!m.texto) { await this.api.texto(sesion, 'Por ahora solo entiendo texto. Escriba su consulta.'); return; }
      const opcion = this.api.tomarOpcion(sesion, m.texto);
      if (/^OP-/i.test(m.texto.trim()) && !opcion) { await this.api.texto(sesion, 'Esa opción ya venció. Pida nuevamente la operación.'); return; }
      await this.motor.atenderExterno(usuario, sesion, m.texto, new Date(m.fecha), opcion);
    } finally { this.api.cerrar(sesion); }
  }
}
