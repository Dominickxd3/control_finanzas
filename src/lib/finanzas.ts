/* ============================================================================
   CLIENTE DE FINANZAS - comunicación tipada con /api/finanzas
   ----------------------------------------------------------------------------
   Separa la capa de datos (API) de la UI. Cada función exige el token del
   usuario autenticado; el backend valida la autorización en todo momento.
============================================================================ */

import { apiRequest } from "@/lib/api";
import type {
  ConfigAhorro,
  FuenteIngreso,
  GastoRecurrente,
  Presupuesto,
  ResumenFinanciero,
  ResultadoSimulacion,
} from "@/lib/types";

export function getResumenFinanciero(token: string): Promise<ResumenFinanciero> {
  return apiRequest<ResumenFinanciero>("/finanzas/resumen", { token });
}

export function simularCompra(
  token: string,
  monto: number,
): Promise<ResultadoSimulacion> {
  return apiRequest<ResultadoSimulacion>("/finanzas/puedo-permitirme", {
    method: "POST",
    body: { monto },
    token,
  });
}

/* ---------- Fuentes de ingreso ---------- */

export function listarFuentes(token: string): Promise<FuenteIngreso[]> {
  return apiRequest<FuenteIngreso[]>("/finanzas/fuentes", { token });
}

export function crearFuente(
  token: string,
  data: Omit<FuenteIngreso, "Id" | "UsuarioId" | "Activo"> & { Activo?: boolean },
): Promise<FuenteIngreso> {
  return apiRequest<FuenteIngreso>("/finanzas/fuentes", {
    method: "POST",
    body: data,
    token,
  });
}

export function eliminarFuente(token: string, id: number): Promise<{ mensaje: string }> {
  return apiRequest(`/finanzas/fuentes/${id}`, { method: "DELETE", token });
}

/* ---------- Gastos recurrentes ---------- */

export function listarGastosRecurrentes(token: string): Promise<GastoRecurrente[]> {
  return apiRequest<GastoRecurrente[]>("/finanzas/gastos-recurrentes", { token });
}

export function crearGastoRecurrente(
  token: string,
  data: Omit<GastoRecurrente, "Id" | "UsuarioId" | "Activo"> & { Activo?: boolean },
): Promise<GastoRecurrente> {
  return apiRequest<GastoRecurrente>("/finanzas/gastos-recurrentes", {
    method: "POST",
    body: data,
    token,
  });
}

export function eliminarGastoRecurrente(token: string, id: number): Promise<{ mensaje: string }> {
  return apiRequest(`/finanzas/gastos-recurrentes/${id}`, { method: "DELETE", token });
}

/* ---------- Presupuestos ---------- */

export function listarPresupuestos(token: string): Promise<Presupuesto[]> {
  return apiRequest<Presupuesto[]>("/finanzas/presupuestos", { token });
}

export function crearPresupuesto(
  token: string,
  data: Omit<Presupuesto, "Id" | "UsuarioId" | "Activo"> & { Activo?: boolean },
): Promise<Presupuesto> {
  return apiRequest<Presupuesto>("/finanzas/presupuestos", {
    method: "POST",
    body: data,
    token,
  });
}

export function eliminarPresupuesto(token: string, id: number): Promise<{ mensaje: string }> {
  return apiRequest(`/finanzas/presupuestos/${id}`, { method: "DELETE", token });
}

/* ---------- Ahorro objetivo ---------- */

export function obtenerAhorro(token: string): Promise<ConfigAhorro | null> {
  return apiRequest<ConfigAhorro | null>("/finanzas/ahorro", { token });
}

export function configurarAhorro(
  token: string,
  data: Pick<ConfigAhorro, "Monto" | "Periodicidad">,
): Promise<ConfigAhorro> {
  return apiRequest<ConfigAhorro>("/finanzas/ahorro", { method: "PUT", body: data, token });
}