/**
 * Un movimiento es un dia de calendario. TypeORM guarda en hora local, asi que
 * se usa la medianoche local: con la medianoche UTC, en Lima quedaba el dia anterior.
 */
export function diaLocal(iso: string): Date {
  const [anio, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  return new Date(anio, mes - 1, dia);
}
