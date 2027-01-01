import 'reflect-metadata';
import { Controller, Get, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configurarApp } from '../src/app.setup';
import { demasiados, Limite, sinPuerto } from '../src/common/limite';

@Controller()
class Demo {
  @Get('demo') ver() { return { ok: true }; }
  @Post('auth/login') entrar() { return { ok: true }; }
}
@Module({ controllers: [Demo] })
class Modulo {}

let app: NestFastifyApplication;
beforeAll(async () => {
  app = await NestFactory.create<NestFastifyApplication>(Modulo, new FastifyAdapter({ trustProxy: 'loopback' }), { logger: false });
  configurarApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(() => app.close());

describe('limites', () => {
  it('cuenta por clave, avisa cuanto falta y se renueva', () => {
    const l = new Limite(2, 60_000);
    expect([l.gastar('a', 0), l.gastar('a', 0), l.gastar('a', 10_000), l.gastar('b', 10_000)]).toEqual([0, 0, 50, 0]);
    expect(l.gastar('a', 60_000)).toBe(0);
    l.gastar('b', 20_000);
    l.olvidar('b');
    expect(l.gastar('b', 20_000)).toBe(0);
    expect([30, 60, 61, 900].map((s) => demasiados('X', s).message)).toEqual(
      ['X. Espere 30 segundos e intente otra vez.', 'X. Espere 1 minuto e intente otra vez.', 'X. Espere 2 minutos e intente otra vez.', 'X. Espere 15 minutos e intente otra vez.']);
  });
  it('quita el puerto que agrega IIS', () =>
    expect(['190.1.2.3:51234', '190.1.2.3', '[2001:db8::1]:443', '2001:db8::1'].map(sinPuerto)).toEqual(['190.1.2.3', '190.1.2.3', '2001:db8::1', '2001:db8::1']));
  it('frena los ingresos de una direccion aunque cambie de puerto o invente otra, sin afectar a las demas', async () => {
    const pedir = (desde: string, url = '/api/auth/login') => app.inject({ method: 'POST', url, headers: { 'x-forwarded-for': desde, origin: 'http://localhost:3000' } });
    for (let i = 0; i < 20; i++) expect((await pedir(`10.0.0.${i}, 190.1.2.3:${5000 + i}`)).statusCode).toBe(201);
    const r = await pedir('10.9.9.9, 190.1.2.3:7000', '/api/auth/login/?x=1');
    expect([r.statusCode, r.json().message]).toEqual([429, 'Demasiados intentos. Espere 5 minutos e intente otra vez.']);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    expect(r.headers['access-control-allow-origin']).toBe('http://localhost:3000'); // la web puede leer el aviso
    expect((await pedir('190.9.9.9:1')).statusCode).toBe(201);
    expect((await app.inject({ url: '/api/demo', headers: { 'x-forwarded-for': '190.1.2.3:1' } })).statusCode).toBe(200);
  });
});
