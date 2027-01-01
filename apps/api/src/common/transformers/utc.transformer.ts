import type { ValueTransformer } from 'typeorm';

/** La base guarda la hora UTC sin decirlo, y el conector la lee como hora local: en Lima salia 5 horas adelantada. */
export const deUtc = (d: Date | null): Date | null =>
  d && new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()));
/** Al reves, para comparar con esa columna */
export const aUtc = (d: Date): Date =>
  new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());

export const utcTransformer: ValueTransformer = {
  from: deUtc,
  to: (v: unknown) => (v instanceof Date ? aUtc(v) : v),
};
