import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { VideoInput } from '@cf/shared';
import { Repository } from 'typeorm';
import { exigirScript, faltaColumna } from '../common/columna';
import { EventsService } from '../events/events.service';
import { UsuariosService } from '../usuarios/usuarios.service';
import { VideoAyuda, VideoVisto } from './entities/video.entity';

const SCRIPT = '027_videos_ayuda.sql';
export type VideoDe = Pick<VideoAyuda, 'Id' | 'Youtube' | 'Titulo' | 'Fecha'> & { Visto: boolean; /** Solo para el administrador */ VistoPor?: number[] };

/** Videos de YouTube que publica un administrador y que cada persona debe ver. */
@Injectable()
export class VideosService {
  constructor(
    @InjectRepository(VideoAyuda) private readonly videos: Repository<VideoAyuda>,
    @InjectRepository(VideoVisto) private readonly vistos: Repository<VideoVisto>,
    private readonly usuarios: UsuariosService,
    private readonly events: EventsService,
  ) {}

  /** Del mas antiguo al mas nuevo. `Disponible: false` si falta el script. */
  async listar(UsuarioId: number, admin: boolean): Promise<{ Disponible: boolean; Videos: VideoDe[] }> {
    try {
      const [lista, vistos] = await Promise.all([this.videos.find({ order: { Id: 'ASC' } }), this.vistos.find(admin ? {} : { where: { UsuarioId } })]);
      return { Disponible: true, Videos: lista.map((v) => {
        const de = vistos.filter((x) => x.VideoId === v.Id).map((x) => x.UsuarioId);
        return { ...v, Visto: de.includes(UsuarioId), ...(admin ? { VistoPor: de } : {}) };
      }) };
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return { Disponible: false, Videos: [] };
    }
  }

  /** Lo publica y les llega al momento a quienes tienen la pagina abierta. A quien lo publica no se le pide verlo. */
  async publicar(UsuarioId: number, { Titulo, Enlace }: VideoInput): Promise<void> {
    const { Id } = await this.videos.save(this.videos.create({ Titulo, Youtube: Enlace })).catch((e) => exigirScript(e, SCRIPT));
    await this.vistos.save({ VideoId: Id, UsuarioId });
    await this.avisar();
  }

  async quitar(Id: number): Promise<void> {
    const r = await this.videos.delete({ Id }).catch((e) => exigirScript(e, SCRIPT));
    if (!r.affected) throw new NotFoundException('Ese video ya no está publicado');
    await this.avisar();
  }

  async marcarVisto(UsuarioId: number, VideoId: number): Promise<void> {
    if (!(await this.videos.findOneBy({ Id: VideoId }).catch((e) => exigirScript(e, SCRIPT)))) return; // lo quitaron mientras lo veia
    await this.vistos.save({ VideoId, UsuarioId }); // si ya estaba, no lo repite
    this.events.emitir(UsuarioId, 'videos');
  }

  private async avisar(): Promise<void> {
    for (const u of await this.usuarios.listar()) if (u.Estado === 'A') this.events.emitir(u.Id, 'videos');
  }
}
