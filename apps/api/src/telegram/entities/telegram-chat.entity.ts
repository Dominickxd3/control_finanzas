import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Que chat de Telegram es de que usuario (tabla de 019_telegram.sql). */
@Entity('TelegramChats')
export class TelegramChat {
  @PrimaryColumn({ type: 'int' })
  UsuarioId: number;

  /** El driver devuelve los BIGINT como texto; los de Telegram caben en un numero */
  @Column({ type: 'bigint', transformer: { to: (v: unknown) => v, from: (v: string | number) => Number(v) } })
  ChatId: number;
}
