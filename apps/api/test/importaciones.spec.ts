/* Registro de importaciones y plantillas: que se anota, quien lo ve y quien lo cambia. Con la capa HTTP real y tablas en memoria. */
import 'reflect-metadata';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { configurarApp } from '../src/app.setup';
import { Importacion } from '../src/importaciones/entities/importacion.entity';
import { PlantillaBoleta } from '../src/importaciones/entities/plantilla.entity';
import { ImportacionesController } from '../src/importaciones/importaciones.controller';
import { ImportacionesService } from '../src/importaciones/importaciones.service';

type Fila = { Id: number } & Record<string, unknown>;
const tabla = () => {
  const filas: Fila[] = [];
  return {
    filas,
    create: (x: object) => x,
    save: vi.fn(async (x: Partial<Fila>) => {
      const previa = filas.find((f) => f.Id === x.Id);
      if (previa) return Object.assign(previa, x);
      const nueva = { ...x, Id: filas.length + 1 } as Fila;
      filas.push(nueva);
      return nueva;
    }),
    find: vi.fn(async () => [...filas]),
    delete: vi.fn(async ({ Id }: { Id?: unknown }) => { const i = filas.findIndex((f) => f.Id === Id); if (i >= 0) filas.splice(i, 1); }),
  };
};
const lecturas = tabla();
const plantillas = tabla();

/** El usuario va en la cabecera: el 1 es administrador */
class Quien implements CanActivate {
  canActivate(c: ExecutionContext) {
    const r = c.switchToHttp().getRequest();
    const Id = Number(r.headers['x-quien']);
    r.user = { Id, Rol: Id === 1 ? 'A' : 'U' };
    return true;
  }
}

let app: NestFastifyApplication;
let base: string;
beforeAll(async () => {
  const mod = await Test.createTestingModule({
    controllers: [ImportacionesController],
    providers: [ImportacionesService, { provide: getRepositoryToken(Importacion), useValue: lecturas }, { provide: getRepositoryToken(PlantillaBoleta), useValue: plantillas }, { provide: APP_GUARD, useClass: Quien }],
  }).setLogger(false as never).compile();
  app = mod.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { logger: false });
  configurarApp(app);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api/importaciones`;
});
afterAll(() => app.close());

const pedir = async (quien: number, ruta = '', method = 'GET', body?: object) => {
  const r = await fetch(base + ruta, { method, body: body && JSON.stringify(body), headers: { 'X-Quien': String(quien), ...(body ? { 'Content-Type': 'application/json' } : {}) } });
  return { status: r.status, json: (await r.json()) as any };
};
const falta = () => Object.assign(new Error('Invalid object'), { number: 208 });
const lectura = { Tipo: 'ESTADO', Formato: 'PDF', Banco: 'BBVA', Motivo: 'SALDO', Leidos: 12 };
const plantilla = { Empresa: 'Empresa Demo', Detecta: 'EMPRESA DEMO S.A.C.', Conceptos: [{ Busca: 'VALE', Nombre: 'Anticipo de sueldo', Adelanto: true }] };

describe('importaciones', () => {
  it('anota solo codigos: nada de texto libre ni datos de mas', async () => {
    expect((await pedir(2, '', 'POST', { ...lectura, Archivo: 'dni.pdf', UsuarioId: 9 })).status).toBe(200);
    expect(lecturas.filas).toEqual([{ Id: 1, UsuarioId: 2, ...lectura, PlantillaId: null }]);
    expect((await pedir(2, '', 'POST', { ...lectura, Banco: 'Ana Torres' })).status).toBe(400);
    expect((await pedir(2, '', 'POST', { ...lectura, Motivo: 'Pagó a Ana' })).status).toBe(400);
  });
  it('solo un administrador ve el registro; sin el script 025 nadie se entera', async () => {
    expect((await pedir(2)).status).toBe(403);
    expect((await pedir(1)).json).toMatchObject({ Disponible: true, Importaciones: [{ Banco: 'BBVA' }] });
    lecturas.save.mockRejectedValueOnce(falta());
    expect((await pedir(3, '', 'POST', lectura)).status).toBe(200);
    lecturas.find.mockRejectedValueOnce(falta());
    expect((await pedir(1)).json).toEqual({ Disponible: false, Importaciones: [] });
    plantillas.find.mockRejectedValueOnce(falta());
    expect((await pedir(2, '/plantillas')).json).toEqual([]);
  });
  it('las plantillas las leen todos y solo un administrador las cambia', async () => {
    for (const [m, r] of [['POST', ''], ['PUT', '/1'], ['DELETE', '/1']]) expect((await pedir(2, `/plantillas${r}`, m, m === 'DELETE' ? undefined : plantilla)).status).toBe(403);
    expect((await pedir(1, '/plantillas', 'POST', plantilla)).status).toBe(201);
    expect((await pedir(1, '/plantillas', 'POST', { ...plantilla, Detecta: 'Otro texto', Empresa: 'empresa démo' })).json.message).toBe('Ya hay una plantilla para Empresa Demo');
    expect((await pedir(1, '/plantillas', 'POST', { ...plantilla, Detecta: '...' })).status).toBe(400);
    expect((await pedir(1, '/plantillas/1', 'PUT', { ...plantilla, Conceptos: [] })).status).toBe(200);
    expect((await pedir(1, '/plantillas/7', 'PUT', plantilla)).status).toBe(404);
    expect((await pedir(2, '/plantillas')).json).toEqual([{ Id: 1, ...plantilla, Conceptos: [] }]);
    expect((await pedir(1, '/plantillas/1', 'DELETE')).status).toBe(200);
    expect(plantillas.filas).toEqual([]);
  });
});
