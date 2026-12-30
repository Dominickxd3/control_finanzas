import { expect, it } from "vitest";
import { transaccionSchema } from "./index.js";
import { aSuNombre, llegaACuentaSuya, separarPropios } from "./propios.js";

it("reconoce solo lo enviado a su propio nombre", () => {
  const si = (d: string) => aSuNombre(d, "Ana Lucía Pérez Rojas");
  for (const d of ["PLIN - ANA PEREZ", "Plin - Ana Pérez", "ANA PEREZ", "PLIN-ANA PERE", "BBVA - ANA LUCIA PEREZ ROJAS"]) expect(si(d), d).toBe(true);
  for (const d of ["ANA PER", "Ana Per*", "PLIN - ANA", "PLIN - LUIS PEREZ", "PEREZ ROJAS", "ANA PEREZ BODEGA", "ANA ANA", "", "PLIN - ANA TORRES"]) expect(si(d), d).toBe(false);
  expect([aSuNombre("ANA PEREZ", "Ana"), aSuNombre("ANA PEREZ", null), aSuNombre(null, "Ana Perez")]).toEqual([false, false, false]);
});

it("los aparta de los gastos, salvo si salieron de una tarjeta de credito", () => {
  const medios = [{ Id: 1, Tipo: "C" }, { Id: 2, Tipo: "D" }, { Id: 3, Tipo: "B", VinculadaId: 2 }, { Id: 4, Tipo: "B", VinculadaId: 1 }, { Id: 5, Tipo: "B", Banco: "Plin" }];
  const m = (Id: number, TarjetaId: number | null, Tipo = "G", Descripcion = "PLIN - ANA PEREZ") => ({ Id, Monto: 5, TarjetaId, Descripcion, categoria: { Tipo } });
  const { resto, propios } = separarPropios([m(1, 1), m(2, 2), m(3, 3), m(4, 4), m(5, null), m(6, 2, "I"), m(7, 2, "G", "BODEGA")], "Ana Perez", medios);
  expect(propios.map((x) => x.Id)).toEqual([2, 3, 5]);
  expect(resto.map((x) => x.Id)).toEqual([1, 4, 6, 7]);
  // Sin esa cuenta en la app, la plata se fue
  expect(separarPropios([m(2, 2), m(3, 3)], "Ana Perez", medios.slice(0, 4)).propios).toEqual([]);
});

it("el motivo solo acepta letras y numeros, hasta 60", () => {
  const vale = (Motivo: string) => transaccionSchema.safeParse({ CategoriaId: 1, Monto: 1, Fecha: "2026-12-01", Motivo }).success;
  expect(["Cañería del baño 2", "", "a".repeat(60)].map(vale)).toEqual([true, true, true]);
  expect(["50% <b>", "a@b", "a".repeat(61)].map(vale)).toEqual([false, false, false]);
});

it("sabe si el envio llega a una cuenta que esta en la app", () => {
  const yape = { Id: 1, Tipo: "B", Banco: "Yape" };
  const llega = (d: string, ...otras: { Tipo: string; Banco: string }[]) => llegaACuentaSuya(d, 1, [yape, ...otras.map((t, i) => ({ ...t, Id: i + 2 }))]);
  expect([llega("PLIN - ANA PEREZ"), llega("ANA PEREZ"), llega("PLIN-ANA PERE", { Tipo: "D", Banco: "BCP" }), llega("PLIN - ANA PEREZ", { Tipo: "C", Banco: "BBVA" })]).toEqual([false, false, false, false]);
  expect([llega("PLIN - ANA PEREZ", { Tipo: "D", Banco: "Interbank" }), llega("BBVA - ANA PEREZ", { Tipo: "D", Banco: "BBVA" }), llega("ANA PEREZ", { Tipo: "B", Banco: "Yape" })]).toEqual([true, true, true]);
});
