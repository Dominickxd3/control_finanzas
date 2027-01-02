import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository, type FindOptionsWhere, type ObjectLiteral } from 'typeorm';
import type { RestablecerInput } from '@cf/shared';
import { Acceso } from '../accesos/entities/acceso.entity';
import type { Origen } from '../accesos/accesos.service';
import { SoporteService } from '../accesos/soporte.service';
import { Boleta, BoletaExtra } from '../boletas/entities/boleta.entity';
import { MovimientoCorreo } from '../buzon/entities/movimiento-correo.entity';
import { faltaColumna } from '../common/columna';
import { EventsService } from '../events/events.service';
import { EstadoTarjeta } from '../tarjetas/entities/estado-tarjeta.entity';
import { Tarjeta } from '../tarjetas/entities/tarjeta.entity';
import { TelegramChat } from '../telegram/entities/telegram-chat.entity';
import { TelegramService } from '../telegram/telegram.service';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';

const MES = 30 * 86_400_000;
/** null: falta un script, no se sabe */
const oNull = <T>(p: Promise<T>): Promise<T | null> => p.catch((e) => { if (faltaColumna(e)) return null; throw e; });
const contar = <T extends ObjectLiteral>(repo: Repository<T>, where: FindOptionsWhere<T>) => oNull(repo.countBy(where));

/** Como tiene configurada su cuenta una persona. Nunca montos, movimientos, direcciones de reenvio ni claves. */
@Injectable()
export class ConfiguracionService {
  constructor(
    @InjectRepository(Tarjeta) private readonly tarjetas: Repository<Tarjeta>,
    @InjectRepository(EstadoTarjeta) private readonly estados: Repository<EstadoTarjeta>,
    @InjectRepository(Boleta) private readonly boletas: Repository<Boleta>,
    @InjectRepository(BoletaExtra) private readonly extras: Repository<BoletaExtra>,
    @InjectRepository(MovimientoCorreo) private readonly correos: Repository<MovimientoCorreo>,
    @InjectRepository(Transaccion) private readonly transacciones: Repository<Transaccion>,
    @InjectRepository(TelegramChat) private readonly chats: Repository<TelegramChat>,
    @InjectRepository(Acceso) private readonly accesos: Repository<Acceso>,
    private readonly usuarios: UsuariosService,
    private readonly soporte: SoporteService,
    private readonly telegram: TelegramService,
    private readonly events: EventsService,
  ) {}

  async ver(UsuarioId: number) {
    await this.exigir(UsuarioId);
    const medios = (await oNull(this.tarjetas.find({ select: { Id: true, Banco: true, Tipo: true, Ultimos4: true, Marca: true, DiaCorte: true, DiaPago: true }, where: { UsuarioId }, order: { Id: 'ASC' } }))) ?? [];
    const ids = medios.map((m) => m.Id);
    const [Estados, mensuales, extras, Avisos, Movimientos, chats, Correo, Fallidos, ultimo, Soporte] = await Promise.all([
      ids.length ? contar(this.estados, { TarjetaId: In(ids) }) : 0,
      contar(this.boletas, { UsuarioId }), contar(this.extras, { UsuarioId }), contar(this.correos, { UsuarioId }), contar(this.transacciones, { UsuarioId }), contar(this.chats, { UsuarioId }),
      oNull(this.usuarios.correoActivo(UsuarioId)),
      contar(this.accesos, { UsuarioId, Resultado: 'CLAVE', Fecha: MoreThan(new Date(Date.now() - MES)) }),
      oNull(this.accesos.findOne({ where: { UsuarioId, Resultado: 'INGRESO' }, order: { Id: 'DESC' } })),
      this.soporte.estado(UsuarioId),
    ]);
    return {
      Medios: medios.map(({ Banco, Tipo, Ultimos4, Marca, DiaCorte, DiaPago }) => ({ Banco, Tipo, Ultimos4, Marca, SinFechas: Tipo === 'C' && (!DiaCorte || !DiaPago) })),
      Cantidades: { Movimientos, Estados, Boletas: mensuales === null ? null : mensuales + (extras ?? 0), Avisos },
      Telegram: chats === null ? null : chats > 0,
      Correo,
      Ingreso: ultimo?.Metodo ?? null,
      Fallidos,
      Soporte,
    };
  }

  /** Solo apaga lo que la persona puede volver a encender ella misma. Queda anotado y ella lo ve en su perfil. */
  async restablecer(admin: Usuario, UsuarioId: number, { Que }: RestablecerInput, origen: Origen): Promise<void> {
    await this.exigir(UsuarioId);
    await this.soporte.anotar(UsuarioId, admin.Id, Que, origen);
    if (Que === 'TELEGRAM') await this.telegram.desconectar(UsuarioId);
    else await this.usuarios.fijarCorreo(UsuarioId, false);
    for (const r of ['soporte', Que === 'TELEGRAM' ? 'telegram' : 'correo-avisos']) this.events.emitir(UsuarioId, r);
  }

  private async exigir(id: number): Promise<void> {
    if (!(await this.usuarios.findById(id))) throw new NotFoundException('Usuario no encontrado');
  }
}
