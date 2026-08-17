/* ============================================================================
   TRANSFORMADOR DECIMAL
   ----------------------------------------------------------------------------
   El driver mssql (tedious) entrega las columnas DECIMAL/NUMERIC como string
   para no perder precision. Este transformer convierte automaticamente a
   number (DOM) al leer y a number al escribir.
============================================================================ */

export const decimalTransformer = {
  to: (value: number): number => value,
  from: (value: string | number | null): number | null =>
    value == null ? null : Number(value),
};