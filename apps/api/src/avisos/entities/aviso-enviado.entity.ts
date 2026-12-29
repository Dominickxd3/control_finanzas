import { Entity, PrimaryColumn } from 'typeorm';

/** Avisos ya enviados por correo (tabla de 006_avisos_correo.sql). */
@Entity('AvisosEnviados')
export class AvisoEnviado {
  @PrimaryColumn({ type: 'int' })
  UsuarioId: number;

  @PrimaryColumn({ type: 'nvarchar', length: 100 })
  AvisoId: string;
}
