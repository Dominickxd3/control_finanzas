/* Capa HTTP real (Fastify, guard JWT, Zod, SSE) con repositorios simulados: sin SQL Server. */
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { configurarApp } from '../src/app.setup';
import { AccesosService } from '../src/accesos/accesos.service';
import { SoporteService } from '../src/accesos/soporte.service';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { EventsModule } from '../src/events/events.module';
import { TarjetasController } from '../src/tarjetas/tarjetas.controller';
import { EstadoTarjeta } from '../src/tarjetas/entities/estado-tarjeta.entity';
import { TarjetaCambio } from '../src/tarjetas/entities/tarjeta-cambio.entity';
import { TarjetasService } from '../src/tarjetas/tarjetas.service';
import { Tarjeta } from '../src/tarjetas/entities/tarjeta.entity';
import { PlanMensualController } from '../src/usuarios/plan-mensual.controller';
import { UsuariosService } from '../src/usuarios/usuarios.service';

const repo = {
  find: vi.fn(async () => []),
  create: vi.fn((x) => x),
  save: vi.fn(async (x) => ({ Id: 1, ...x })),
  update: vi.fn(async (_donde: object, _datos: object) => ({ affected: 1 })),
  delete: vi.fn(async () => ({ affected: 0 })),
};

const usuarios = {
  findById: async (Id: number) => ({ Id }),
  planMensual: vi.fn(async () => ({ Sueldo: null, Ingreso: null, Gasto: null })),
  guardarPlanMensual: vi.fn(async (_id: number, _plan: object) => undefined),
};

let app: NestFastifyApplication;
let base: string;
const tokens: Record<number, string> = {};

beforeAll(async () => {
  process.env.JWT_SECRET = 'solo-para-pruebas';
  const mod = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      PassportModule.register({ defaultStrategy: 'jwt' }),
      JwtModule.register({ secret: 'solo-para-pruebas' }),
      EventsModule,
    ],
    controllers: [TarjetasController, PlanMensualController],
    providers: [
      TarjetasService,
      JwtStrategy,
      { provide: UsuariosService, useValue: usuarios },
      { provide: SoporteService, useValue: {} },
      { provide: AccesosService, useValue: {} }, // sin 010: no hay sesiones que revisar
      { provide: getRepositoryToken(Tarjeta), useValue: repo },
      { provide: getRepositoryToken(TarjetaCambio), useValue: { find: async () => [] } },
      { provide: getRepositoryToken(EstadoTarjeta), useValue: { find: async () => [] } },
      { provide: APP_GUARD, useClass: JwtAuthGuard },
    ],
  }).compile();
  app = mod.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { forceCloseConnections: true });
  configurarApp(app);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api`;
  const jwt = mod.get(JwtService);
  for (const id of [1, 2]) tokens[id] = jwt.sign({ sub: id });
});

afterAll(() => app.close());

const pedir = (ruta: string, usuario?: number, init: RequestInit = {}) =>
  fetch(base + ruta, {
    ...init,
    headers: {
      ...(usuario ? { Authorization: `Bearer ${tokens[usuario]}` } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

const tarjeta = { Banco: 'Banco', Alias: 'Diaria', Tipo: 'D', Ultimos4: '1234', Moneda: 'PEN' };

describe('API sobre Fastify', () => {
  it('exige JWT, tambien en el flujo de eventos', async () => {
    expect((await pedir('/tarjetas')).status).toBe(401);
    expect((await pedir('/events')).status).toBe(401);
  });

  it('filtra por el usuario del token', async () => {
    expect((await pedir('/tarjetas', 2)).status).toBe(200);
    expect(repo.find).toHaveBeenLastCalledWith({ where: { UsuarioId: 2 }, order: { Id: 'ASC' } });
  });

  it('valida con Zod e ignora un UsuarioId enviado por el cliente', async () => {
    const malo = await pedir('/tarjetas', 1, { method: 'POST', body: JSON.stringify({ ...tarjeta, Ultimos4: '12' }) });
    expect(malo.status).toBe(400);
    const bueno = await pedir('/tarjetas', 1, {
      method: 'POST',
      body: JSON.stringify({ ...tarjeta, UsuarioId: 2, CVV: '123' }),
    });
    expect(bueno.status).toBe(201);
    expect(repo.save.mock.lastCall![0]).toMatchObject({ UsuarioId: 1 });
    expect(repo.save.mock.lastCall![0]).not.toHaveProperty('CVV');
  });

  it('edita solo la tarjeta del usuario y vacia lo que no se envia', async () => {
    const editar = (cuerpo: object) => pedir('/tarjetas/5', 1, { method: 'PUT', body: JSON.stringify(cuerpo) });
    expect((await editar({ ...tarjeta, LineaCredito: 900, UsuarioId: 2 })).status).toBe(200);
    expect(repo.update).toHaveBeenLastCalledWith(
      { Id: 5, UsuarioId: 1 },
      { ...tarjeta, Marca: null, LineaCredito: null, DiaCorte: null, DiaPago: null },
    );
    expect((await editar({ ...tarjeta, Ultimos4: 'x' })).status).toBe(400);
    repo.update.mockResolvedValueOnce({ affected: 0 });
    expect((await editar(tarjeta)).status).toBe(404);
  });

  it('guarda el plan mensual solo del usuario del token', async () => {
    const guardar = (cuerpo: object, usuario?: number) => pedir('/plan-mensual', usuario, { method: 'PUT', body: JSON.stringify(cuerpo) });
    expect((await guardar({ Sueldo: 3000 })).status).toBe(401);
    expect(await (await pedir('/plan-mensual', 2)).json()).toEqual({ Sueldo: null, Ingreso: null, Gasto: null });
    expect((await guardar({ Sueldo: 0 }, 2)).status).toBe(400);
    expect((await guardar({ Sueldo: 3000, Gasto: -1 }, 2)).status).toBe(400);
    const afp = { Nombre: 'AFP', Monto: 221 };
    expect((await guardar({ Sueldo: 200, Descuentos: [afp] }, 2)).status).toBe(400); // descuentos mayores que el sueldo
    expect((await guardar({ Sueldo: 1700.5, Descuentos: [afp], IngresoMes: 1600, Gasto: 1000, Id: 1 }, 2)).status).toBe(200);
    await guardar({ Sueldo: 3000 }, 2); // sin gasto maximo ni descuentos: se quitan
    expect(usuarios.guardarPlanMensual.mock.calls).toEqual([
      [2, { Sueldo: 1700.5, Descuentos: [afp], IngresoMes: 1600, Gasto: 1000 }],
      [2, { Sueldo: 3000, Descuentos: [] }],
    ]);
  });

  it('permite DELETE desde el navegador (CORS)', async () => {
    const res = await fetch(base + '/tarjetas/1', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'DELETE' },
    });
    expect(res.headers.get('access-control-allow-methods')).toContain('DELETE');
  });

  it('avisa por SSE solo al usuario que hizo el cambio', async () => {
    const abortar = new AbortController();
    const escuchar = async (usuario: number) => {
      const res = await pedir('/events', usuario, { signal: abortar.signal });
      const estado = { texto: '' };
      const lector = res.body!.getReader();
      void (async () => {
        for (;;) {
          const { value, done } = await lector.read();
          if (done) break;
          estado.texto += new TextDecoder().decode(value);
        }
      })().catch(() => {});
      return estado;
    };
    const uno = await escuchar(1);
    const dos = await escuchar(2);
    await pedir('/tarjetas', 1, { method: 'POST', body: JSON.stringify(tarjeta) });
    await new Promise((r) => setTimeout(r, 300));
    abortar.abort();
    expect(uno.texto).toContain('"recurso":"tarjetas"');
    expect(dos.texto).not.toContain('tarjetas');
  });
});
