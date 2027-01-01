/* Registro de errores por persona: que se anota, que se oculta y quien lo ve. Con la capa HTTP real y una tabla en memoria. */
import 'reflect-metadata';
import { Controller, Get, NotFoundException, Param, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { configurarApp } from '../src/app.setup';
import { aUtc, deUtc } from '../src/common/transformers/utc.transformer';
import { RegistroError } from '../src/errores/entities/registro-error.entity';
import { ErroresController } from '../src/errores/errores.controller';
import { ErroresFilter } from '../src/errores/errores.filter';
import { ErroresService, sinDatos } from '../src/errores/errores.service';

const filas: Record<string, unknown>[] = [];
const repo = {
  create: (x: object) => x,
  save: vi.fn(async (x: object) => { filas.push({ Id: filas.length + 1, Fecha: new Date(), ...x }); }),
  find: vi.fn(async ({ where }: { where: { UsuarioId: number } }) => filas.filter((f) => f.UsuarioId === where.UsuarioId).reverse()),
  delete: vi.fn(async () => ({})),
};

@Controller('demo')
class Demo {
  @Get('no/:id') no(@Param('id') id: string) { throw new NotFoundException(`No existe «Cena con Ana» ${id} de S/ 1,250.40`); }
  @Get('rompe') rompe() { throw new Error('clave de Ana 99999'); }
  @Get('bien') bien() { return { ok: true }; }
}
/** El usuario va en la cabecera: el 1 es administrador */
class Quien implements CanActivate {
  canActivate(c: ExecutionContext) {
    const r = c.switchToHttp().getRequest();
    const Id = Number(r.headers['x-quien']);
    if (Id) r.user = { Id, Rol: Id === 1 ? 'A' : 'U' };
    return true;
  }
}

let app: NestFastifyApplication;
let base: string;
beforeAll(async () => {
  const mod = await Test.createTestingModule({
    controllers: [ErroresController, Demo],
    providers: [ErroresService, { provide: getRepositoryToken(RegistroError), useValue: repo }, { provide: APP_FILTER, useClass: ErroresFilter }, { provide: APP_GUARD, useClass: Quien }],
  }).setLogger(false as never).compile();
  app = mod.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { logger: false });
  configurarApp(app);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api`;
});
afterAll(() => app.close());

const pedir = async (ruta: string, quien?: number, body?: object) => {
  const r = await fetch(base + ruta, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { 'User-Agent': 'Prueba', ...(quien ? { 'X-Quien': String(quien) } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) } });
  return { status: r.status, json: (await r.json()) as Record<string, any> };
};

describe('errores de cada persona', () => {
  it('quita del mensaje lo que es de la persona', () => {
    expect(sinDatos('Pagó «Cena con Ana» S/ 1,250.40 a ana@x.pe, tarjeta 4557 y "Luis" el 12')).toBe('Pagó «…» S/ # a (correo) tarjeta # y "…" el 12');
  });
  it('anota lo que fallo sin cambiar la respuesta, sin numeros en la ruta ni detalles internos', async () => {
    const r = await pedir('/demo/no/834', 2);
    expect([r.status, r.json.message]).toEqual([404, 'No existe «Cena con Ana» 834 de S/ 1,250.40']);
    expect((await pedir('/demo/rompe', 2)).status).toBe(500);
    await pedir('/demo/bien', 2);
    expect(filas).toMatchObject([
      { UsuarioId: 2, Codigo: 404, Lugar: 'GET /api/demo/no/:id', Mensaje: 'No existe «…» # de S/ #', Navegador: 'Prueba' },
      { UsuarioId: 2, Codigo: 500, Lugar: 'GET /api/demo/rompe', Mensaje: 'Error interno (Error)' },
    ]);
    expect(JSON.stringify(filas)).not.toMatch(/Ana|834|1,250|99999/);
  });
  it('no repite el mismo error seguido, ni anota a quien no ingreso', async () => {
    await pedir('/demo/no/835', 2);
    await pedir('/demo/no/1');
    expect(filas).toHaveLength(2);
  });
  it('la pantalla tambien avisa', async () => {
    expect((await pedir('/errores', 3, { Lugar: '/tarjetas', Mensaje: 'El archivo no es un PDF válido' })).status).toBe(200);
    expect(filas.at(-1)).toMatchObject({ UsuarioId: 3, Codigo: null, Lugar: '/tarjetas' });
    expect((await pedir('/errores', 3, { Lugar: 'http://otro', Mensaje: 'x' })).status).toBe(400);
  });
  it('solo un administrador los ve, y solo los de esa persona', async () => {
    expect((await pedir('/errores/2', 3)).status).toBe(403);
    const r = (await pedir('/errores/2', 1)).json;
    expect(r.Disponible).toBe(true);
    expect(r.Errores.map((e: RegistroError) => e.Codigo)).toEqual([500, 404]);
  });
  it('sin el script 023, o si la base falla, la persona recibe su respuesta de siempre', async () => {
    const falta = Object.assign(new Error('Invalid object'), { number: 208 });
    repo.save.mockRejectedValueOnce(falta);
    expect((await pedir('/demo/rompe', 5)).status).toBe(500);
    repo.find.mockRejectedValueOnce(falta);
    expect((await pedir('/errores/2', 1)).json).toEqual({ Disponible: false, Errores: [] });
  });
  it('la hora UTC de la base se lee bien y se compara bien', () => {
    const leida = new Date(2027, 0, 1, 19, 48, 1); // el conector la toma como hora local
    expect(deUtc(leida)!.toISOString()).toBe('2027-01-01T19:48:01.000Z');
    expect(aUtc(deUtc(leida)!)).toEqual(leida);
    expect(deUtc(null)).toBeNull();
  });
});
