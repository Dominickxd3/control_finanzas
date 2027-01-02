/* Videos de ayuda: quien los publica, a quien le falta verlos y que pasa sin la tabla. Con la capa HTTP real y tablas en memoria. */
import 'reflect-metadata';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { configurarApp } from '../src/app.setup';
import { EventsService } from '../src/events/events.service';
import { UsuariosService } from '../src/usuarios/usuarios.service';
import { VideoAyuda, VideoVisto } from '../src/videos/entities/video.entity';
import { VideosController } from '../src/videos/videos.controller';
import { VideosService } from '../src/videos/videos.service';

let publicados: { Id: number; Youtube: string; Titulo: string }[] = [];
const vistos = new Map<string, { VideoId: number; UsuarioId: number }>();
const videos = {
  create: (x: object) => x,
  find: vi.fn(async () => publicados),
  save: vi.fn(async (x: { Youtube: string; Titulo: string }) => { const v = { Id: publicados.length + 1, ...x }; publicados.push(v); return v; }),
  findOneBy: async ({ Id }: { Id: number }) => publicados.find((v) => v.Id === Id) ?? null,
  delete: async ({ Id }: { Id: number }) => { const n = publicados.length; publicados = publicados.filter((v) => v.Id !== Id); return { affected: n - publicados.length }; },
};
const repoVistos = {
  find: async ({ where }: { where?: { UsuarioId: number } }) => [...vistos.values()].filter((v) => !where || v.UsuarioId === where.UsuarioId),
  save: async (v: { VideoId: number; UsuarioId: number }) => vistos.set(`${v.VideoId}|${v.UsuarioId}`, v),
};
const emitir = vi.fn();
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
beforeAll(async () => {
  const mod = await Test.createTestingModule({
    controllers: [VideosController],
    providers: [VideosService, { provide: getRepositoryToken(VideoAyuda), useValue: videos }, { provide: getRepositoryToken(VideoVisto), useValue: repoVistos },
      { provide: UsuariosService, useValue: { listar: async () => [{ Id: 1, Estado: 'A' }, { Id: 2, Estado: 'A' }, { Id: 3, Estado: 'B' }] } },
      { provide: EventsService, useValue: { emitir } }, { provide: APP_GUARD, useClass: Quien }],
  }).setLogger(false as never).compile();
  app = mod.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { logger: false });
  configurarApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(() => app.close());
const pedir = async (quien: number, method: 'GET' | 'POST' | 'DELETE', ruta = '', payload?: object) => {
  const r = await app.inject({ method, url: `/api/videos${ruta}`, headers: { 'x-quien': String(quien) }, ...(payload ? { payload } : {}) });
  return { status: r.statusCode, json: r.json() };
};

it('solo un administrador publica y quita; a cada persona activa le llega el aviso', async () => {
  const video = { Titulo: 'Cómo registrar', Enlace: 'https://youtu.be/abcDEF12_-3' };
  expect((await pedir(2, 'POST', '', video)).status).toBe(403);
  expect((await pedir(2, 'DELETE', '/1')).status).toBe(403);
  expect((await pedir(1, 'POST', '', { ...video, Enlace: 'https://vimeo.com/1' })).status).toBe(400);
  expect((await pedir(1, 'POST', '', video)).status).toBe(201);
  expect(publicados).toEqual([{ Id: 1, Titulo: 'Cómo registrar', Youtube: 'abcDEF12_-3' }]);
  expect(emitir.mock.calls).toEqual([[1, 'videos'], [2, 'videos']]); // no a la cuenta bloqueada
});

it('queda visto una sola vez, y quien falta solo lo sabe el administrador', async () => {
  expect((await pedir(1, 'GET')).json.Videos).toMatchObject([{ Visto: true, VistoPor: [1] }]);
  expect((await pedir(2, 'GET')).json.Videos).toEqual([{ Id: 1, Titulo: 'Cómo registrar', Youtube: 'abcDEF12_-3', Visto: false }]);
  expect([(await pedir(2, 'POST', '/1/visto')).status, (await pedir(2, 'POST', '/1/visto')).status, (await pedir(2, 'POST', '/99/visto')).status]).toEqual([200, 200, 200]);
  expect((await pedir(2, 'GET')).json.Videos[0].Visto).toBe(true);
  expect((await pedir(1, 'GET')).json.Videos[0].VistoPor).toEqual([1, 2]);
  expect([(await pedir(1, 'DELETE', '/1')).status, (await pedir(1, 'DELETE', '/1')).status]).toEqual([200, 404]);
});

it('sin la tabla no hay videos y la app sigue igual', async () => {
  videos.find.mockRejectedValueOnce({ number: 208 });
  expect((await pedir(2, 'GET')).json).toEqual({ Disponible: false, Videos: [] });
});
