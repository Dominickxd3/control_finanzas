import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import { utcTransformer } from '../../common/transformers/utc.transformer';

/** Tabla dbo.VideosAyuda (027_videos_ayuda.sql) */
@Entity('VideosAyuda')
export class VideoAyuda {
  @PrimaryGeneratedColumn()
  Id: number;

  /** Codigo del video en YouTube */
  @Column({ type: 'varchar', length: 11 })
  Youtube: string;

  @Column({ type: 'nvarchar', length: 80 })
  Titulo: string;

  /** La pone la base */
  @Column({ type: 'datetime2', insert: false, transformer: utcTransformer })
  Fecha: Date;
}

@Entity('VideosVistos')
export class VideoVisto {
  @PrimaryColumn({ type: 'int' })
  VideoId: number;

  @PrimaryColumn({ type: 'int' })
  UsuarioId: number;
}
