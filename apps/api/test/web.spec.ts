/* En el servidor, la misma API entrega la web compilada. */
import 'reflect-metadata';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { configurarApp } from '../src/app.setup';
import { servirWeb } from '../src/web';

@Controller('demo')
class Demo { @Get() ver() { return { ok: true }; } }
@Module({ controllers: [Demo] })
class Modulo {}

let app: NestFastifyApplication;
let raiz: string;
const pedir = (url: string) => app.inject({ method: 'GET', url });

beforeAll(async () => {
  raiz = mkdtempSync(join(tmpdir(), 'web-'));
  mkdirSync(join(raiz, 'dist', 'assets'), { recursive: true });
  writeFileSync(join(raiz, 'secreto.txt'), 'privado');
  writeFileSync(join(raiz, 'dist', 'index.html'), '<title>App</title>');
  writeFileSync(join(raiz, 'dist', 'assets', 'a-1.js'), 'let a');
  app = await NestFactory.create<NestFastifyApplication>(Modulo, new FastifyAdapter(), { logger: false });
  configurarApp(app);
  expect(await servirWeb(app, join(raiz, 'nada'))).toBe(false);
  expect(await servirWeb(app, join(raiz, 'dist'))).toBe(true);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => { await app.close(); rmSync(raiz, { recursive: true }); });

it('entrega la web, sus pantallas y la API en la misma direccion', async () => {
  for (const url of ['/', '/transacciones', '/perfil?ver=conexiones']) {
    const r = await pedir(url);
    expect([r.statusCode, r.body, r.headers['cache-control']], url).toEqual([200, '<title>App</title>', 'no-cache']);
  }
  const inicio = await pedir('/');
  expect(inicio.headers['content-security-policy']).toContain("script-src 'self' https://accounts.google.com/gsi/client;");
  expect(inicio.headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' });
  expect((await pedir('/api/demo')).headers['cache-control']).toBe('no-store');
  const js = await pedir('/assets/a-1.js');
  expect(js.headers['content-type']).toContain('javascript');
  expect(js.headers['cache-control']).toContain('immutable');
  expect((await pedir('/api/demo')).json()).toEqual({ ok: true });
});
it('lo que no existe da 404 y no se sale de su carpeta', async () => {
  for (const url of ['/api', '/api/nada', '/assets/nada.js', '/../secreto.txt', '/..%2fsecreto.txt', '/%2e%2e/secreto.txt', '/..%5csecreto.txt', '/%zz.js']) {
    const r = await pedir(url);
    expect(r.statusCode, url).toBeGreaterThanOrEqual(400);
    expect(r.statusCode, url).toBeLessThan(500);
    expect(r.body).not.toContain('privado');
  }
});
