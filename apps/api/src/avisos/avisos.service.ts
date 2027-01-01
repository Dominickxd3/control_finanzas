import {
  BadGatewayException, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import { calcularAvisos, internosDelBuzon, pagosPorVencimiento, separarPropios } from '@cf/shared';
import { BuzonService } from '../buzon/buzon.service';
import { MetasAhorroService } from '../metas-ahorro/metas-ahorro.service';
import { EstadosTarjetaService } from '../tarjetas/estados-tarjeta.service';
import { TarjetasService } from '../tarjetas/tarjetas.service';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { UsuariosService } from '../usuarios/usuarios.service';
import { CorreoService } from './correo.service';
import { AvisoEnviado } from './entities/aviso-enviado.entity';
import { correoDeActivacion, correoDeAvisos } from './plantilla';

/* ============================================================================
   AVISOS POR CORREO
   ----------------------------------------------------------------------------
   Cada hora, de 8:00 a 21:59, envia a quien lo activo los avisos que aun no
   recibio, juntos en un solo correo. Son los mismos de la pantalla
   Notificaciones (calcularAvisos de @cf/shared).
============================================================================ */

const HORA = 3_600_000;
const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

@Injectable()
export class AvisosService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Avisos');
  private readonly relojes: NodeJS.Timeout[] = [];
  private ocupado = false;

  constructor(
    @InjectRepository(AvisoEnviado) private readonly enviados: Repository<AvisoEnviado>,
    @InjectRepository(Transaccion) private readonly transacciones: Repository<Transaccion>,
    private readonly tarjetas: TarjetasService,
    private readonly metas: MetasAhorroService,
    private readonly usuarios: UsuariosService,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
    private readonly estados: EstadosTarjetaService,
    private readonly buzon: BuzonService,
  ) {}

  onApplicationBootstrap() {
    if (!this.correo.disponible) return this.log.log('Correo sin configurar (SMTP_* en .env): no se enviaran avisos');
    const revisar = () => void this.revisar(new Date());
    this.relojes.push(setTimeout(revisar, 60_000).unref(), setInterval(revisar, HORA).unref());
  }

  onApplicationShutdown() {
    this.relojes.forEach((r) => clearTimeout(r));
  }

  private get url() {
    const base = this.config.get<string>('APP_URL')?.trim().replace(/\/+$/, '');
    return base ? `${base}/notificaciones` : '';
  }

  async estado(usuario: Usuario) {
    return { Activo: await this.usuarios.correoActivo(usuario.Id), Disponible: this.correo.disponible, Correo: usuario.Email };
  }

  /** Al activar se envia un correo de prueba: si no sale, no queda activado. */
  async activar(usuario: Usuario, activo: boolean) {
    if (activo && !(await this.usuarios.correoActivo(usuario.Id))) {
      if (!this.correo.disponible) throw new ServiceUnavailableException('Los avisos por correo no están disponibles por ahora.');
      try {
        await this.correo.enviar({ para: usuario.Email, ...correoDeActivacion(usuario.Nombre, this.url) });
      } catch (e) {
        this.log.error(`No se pudo enviar el correo de prueba: ${mensaje(e)}`);
        throw new BadGatewayException('No se pudo enviar el correo de prueba. Intente más tarde.');
      }
    }
    await this.usuarios.fijarCorreo(usuario.Id, activo);
    return this.estado(usuario);
  }

  async revisar(ahora: Date): Promise<void> {
    if (this.ocupado || !this.correo.disponible || ahora.getHours() < 8 || ahora.getHours() >= 22) return;
    this.ocupado = true;
    try {
      for (const usuario of await this.usuarios.conCorreo()) {
        // El fallo de un usuario no deja sin avisos a los demas
        await this.avisar(usuario, ahora).catch((e) => this.log.error(`Usuario ${usuario.Id}: ${mensaje(e)}`));
      }
    } catch (e) {
      this.log.error(`No se pudieron revisar los avisos: ${mensaje(e)}`);
    } finally {
      this.ocupado = false;
    }
  }

  private async avisar(usuario: Usuario, ahora: Date): Promise<void> {
    const UsuarioId = usuario.Id;
    // Si una parte no carga se omiten solo sus avisos, igual que en la pantalla
    const parte = <T>(p: Promise<T>) =>
      p.catch((e) => {
        this.log.warn(`Usuario ${UsuarioId}, aviso omitido: ${mensaje(e)}`);
        return undefined;
      });
    // Un año hacia atras: el monto por pagar depende del periodo de la tarjeta y de sus cuotas
    const rango = Between(new Date(ahora.getFullYear() - 1, ahora.getMonth(), 1), new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59));
    const [transacciones, tarjetas, metas, plan] = await Promise.all([
      parte(this.transacciones.find({
        where: { UsuarioId, Fecha: rango }, relations: { categoria: true },
        // TarjetaId no viene por defecto, y sin ella el correo no sabria cuanto pagar
        select: { Id: true, Monto: true, Fecha: true, Descripcion: true, TarjetaId: true, categoria: { Id: true, Tipo: true } },
      })),
      parte(this.tarjetas.listar(UsuarioId)),
      parte(this.metas.listar(UsuarioId)),
      parte(this.usuarios.planMensual(UsuarioId)),
    ]);
    // Con el estado de cuenta mandan el cierre y el total del banco, igual que en la pantalla
    const [guardado, buzon] = await Promise.all([parte(this.estados.listar(UsuarioId)), parte(this.buzon.estado(UsuarioId))]);
    const estados = guardado?.Tarjetas ?? {};
    const suyas = transacciones && separarPropios(transacciones, usuario.Nombre, tarjetas ?? []).resto;
    // Lo que ya pago no avisa. Sin poder saberlo, mejor no decirle que pague
    const pagos = tarjetas && buzon && pagosPorVencimiento(tarjetas, suyas ?? [], internosDelBuzon({}, buzon.Movimientos, buzon.Pagos, tarjetas), estados, estados, ahora);
    const avisos = calcularAvisos({ transacciones: suyas, tarjetas: pagos && tarjetas, metas, plan, estados, pagos }, ahora);
    if (avisos.length === 0) return;

    const ya = new Set((await this.enviados.find({ where: { UsuarioId } })).map((e) => e.AvisoId));
    const nuevos = avisos.filter((a) => !ya.has(a.id));
    if (nuevos.length === 0) return;

    // Se anota antes de enviar: si la base falla, no se repite el mismo correo cada hora
    await this.enviados.insert(nuevos.map((a) => ({ UsuarioId, AvisoId: a.id })));
    try {
      await this.correo.enviar({ para: usuario.Email, ...correoDeAvisos(usuario.Nombre, nuevos, this.url) });
    } catch (e) {
      await this.enviados.delete({ UsuarioId, AvisoId: In(nuevos.map((a) => a.id)) }); // se reintenta en una hora
      throw e;
    }
  }
}
