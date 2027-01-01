/* Control de accesos de punta a punta (Fastify, guards, JWT) con tablas en memoria: sin SQL Server ni Google. */
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { getRepositoryToken } from '@nestjs/typeorm';
import { generateKeyPair, SignJWT } from 'jose';
import type { FindOperator } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_DISPONIBLE } from '../src/common/columna';
import { AccesosService } from '../src/accesos/accesos.service';
import { AdministracionController } from '../src/accesos/administracion.controller';
import { AdministracionService } from '../src/accesos/administracion.service';
import { Acceso } from '../src/accesos/entities/acceso.entity';
import { configurarApp } from '../src/app.setup';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { GoogleService } from '../src/auth/google.service';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { Boleta } from '../src/boletas/entities/boleta.entity';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { EventsModule } from '../src/events/events.module';
import { TarjetasController } from '../src/tarjetas/tarjetas.controller';
import { TarjetasService } from '../src/tarjetas/tarjetas.service';
import { Usuario } from '../src/usuarios/entities/usuario.entity';
import { UsuariosService } from '../src/usuarios/usuarios.service';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

type Fila = Record<string, unknown> & { Id: number };
const cumple = (f: Fila, w: object = {}) =>
  Object.entries(w).every(([k, v]) => {
    const op = v as FindOperator<unknown> | null;
    if (op && typeof op === 'object' && 'type' in op) return op.type === 'isNull' ? f[k] == null : (f[k] as Date) > (op.value as Date);
    return f[k] === v;
  });

function tabla(porDefecto: () => object) {
  const filas: Fila[] = [];
  let ultimo = 0;
  return {
    filas,
    create: (x: object) => x,
    save: async (x: object) => { const f = { Id: ++ultimo, ...porDefecto(), ...x } as Fila; filas.push(f); return { ...f }; },
    find: async ({ where, order, take }: { where?: object; order?: { Id?: string }; take?: number } = {}) => {
      const r = filas.filter((f) => cumple(f, where)).map((f) => ({ ...f }));
      return (order?.Id === 'DESC' ? r.reverse() : r).slice(0, take);
    },
    findOne: async ({ where }: { where: object }) => { const f = filas.find((x) => cumple(x, where)); return f ? { ...f } : null; },
    findOneBy: async (where: object) => { const f = filas.find((x) => cumple(x, where)); return f ? { ...f } : null; },
    update: async (where: object, datos: object) => { const r = filas.filter((f) => cumple(f, where)); r.forEach((f) => Object.assign(f, datos)); return { affected: r.length }; },
    delete: async (where: object) => { const i = filas.findIndex((f) => cumple(f, where)); if (i >= 0) filas.splice(i, 1); return { affected: i >= 0 ? 1 : 0 }; },
  };
}

const usuarios = tabla(() => ({ Estado: 'P', Rol: 'U', Bloqueados: null, FechaCreacion: new Date() }));
const accesos = tabla(() => ({ Fecha: new Date(), Latitud: null, Longitud: null, SinUbicacion: null, CerradaEn: null }));

const boletas = { countBy: vi.fn(async () => 0) };

let app: NestFastifyApplication;
let base: string;
let firmar: (datos: object, audiencia?: string) => Promise<string>;

beforeAll(async () => {
  process.env.JWT_SECRET = 'solo-para-pruebas';
  process.env.GOOGLE_CLIENT_ID = 'mi-app';
  const mod = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      PassportModule.register({ defaultStrategy: 'jwt' }),
      JwtModule.register({ secret: 'solo-para-pruebas' }),
      EventsModule,
    ],
    controllers: [AuthController, AdministracionController, TarjetasController],
    providers: [
      AuthService, AccesosService, AdministracionService, GoogleService, JwtStrategy, UsuariosService,
      { provide: TarjetasService, useValue: { listar: async () => [], crear: async () => ({ Id: 1 }) } },
      { provide: getRepositoryToken(Usuario), useValue: usuarios },
      { provide: getRepositoryToken(Boleta), useValue: boletas },
      { provide: getRepositoryToken(Acceso), useValue: accesos },
      { provide: APP_GUARD, useClass: JwtAuthGuard },
    ],
  }).compile();
  // Estas dos usan SQL propio
  mod.get(UsuariosService).findByEmail = (Email) => usuarios.findOneBy({ Email }) as unknown as Promise<Usuario | null>;
  mod.get(AccesosService).resumen = async () => [];
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  mod.get(GoogleService).llaves = async () => publicKey;
  firmar = (datos, audiencia = 'mi-app') =>
    new SignJWT({ ...datos }).setProtectedHeader({ alg: 'RS256' }).setIssuer('https://accounts.google.com').setAudience(audiencia).setExpirationTime('5m').sign(privateKey);
  app = mod.createNestApplication<NestFastifyApplication>(new FastifyAdapter({ trustProxy: 'loopback' }), { forceCloseConnections: true });
  configurarApp(app);
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/api`;
});
afterAll(async () => { await app.close(); delete process.env.GOOGLE_CLIENT_ID; });

let prueba = 0; // cada prueba entra desde su propia direccion: el limite es por IP
beforeEach(() => { prueba++; });

async function pedir(ruta: string, { token, body, method = body ? 'POST' : 'GET' }: { token?: string; body?: object; method?: string } = {}) {
  const r = await fetch(base + ruta, {
    method, body: body && JSON.stringify(body),
    headers: { 'User-Agent': 'Prueba', 'X-Forwarded-For': `127.0.0.${prueba}`, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
  });
  return { status: r.status, json: (await r.json()) as Record<string, any> };
}
const cuenta = (n: string) => ({ Nombre: n, Email: `${n.toLowerCase()}@ejemplo.test`, Password: 'clave-de-prueba' });
const entrar = async (n: string) => pedir('/auth/login', { body: { Email: cuenta(n).Email, Password: cuenta(n).Password } });

describe('control de accesos', () => {
  let admin: string;
  let ana: string;

  it('la primera cuenta es la del administrador; las demas quedan pendientes', async () => {
    expect((await pedir('/auth/registro', { body: cuenta('Jefe') })).json).toEqual({ pendiente: false });
    admin = (await entrar('Jefe')).json.accessToken;
    expect((await pedir('/auth/registro', { body: cuenta('Ana') })).json).toEqual({ pendiente: true });
    const r = await entrar('Ana');
    expect([r.status, r.json.accessToken]).toEqual([403, undefined]);
    expect(r.json.message).toContain('pendiente');
    expect(accesos.filas.at(-1)).toMatchObject({ UsuarioId: 2, Resultado: 'NEGADO', Metodo: 'C', Ip: '127.0.0.1', Navegador: 'Prueba' });
  });

  it('al aceptarla entra; no ve la administracion ni puede cambiar accesos', async () => {
    expect((await pedir('/administracion/usuarios/2', { token: admin, method: 'PATCH', body: { Estado: 'A' } })).status).toBe(200);
    ana = (await entrar('Ana')).json.accessToken;
    expect((await pedir('/auth/perfil', { token: ana })).json).toMatchObject({ nombre: 'Ana', admin: false, bloqueados: [], pedirUbicacion: true });
    expect((await pedir('/administracion', { token: ana })).status).toBe(403);
    expect((await pedir('/administracion/usuarios/2', { token: ana, method: 'PATCH', body: { Rol: 'A' } })).status).toBe(403);
    const { usuarios: lista } = (await pedir('/administracion', { token: admin })).json;
    expect(lista).toHaveLength(2);
    expect(JSON.stringify(lista)).not.toContain('PasswordHash');
  });

  it('guarda desde donde ingreso, o por que no se sabe', async () => {
    expect((await pedir('/auth/ubicacion', { token: ana, body: { Latitud: -12.05, Longitud: -77.04, PrecisionM: 20.4 } })).status).toBe(200);
    expect(accesos.filas.at(-1)).toMatchObject({ Latitud: -12.05, Longitud: -77.04, PrecisionM: 20 });
    expect((await pedir('/auth/perfil', { token: ana })).json.pedirUbicacion).toBe(false);
    expect((await pedir('/auth/ubicacion', { token: ana, body: { Latitud: 200, Longitud: 0, PrecisionM: 1 } })).status).toBe(400);
  });

  it('un modulo quitado se puede ver pero no cambiar', async () => {
    await pedir('/administracion/usuarios/2', { token: admin, method: 'PATCH', body: { Bloqueados: ['tarjetas'] } });
    const tarjeta = { Banco: 'Banco', Alias: 'Diaria', Tipo: 'D', Ultimos4: '1234', Moneda: 'PEN' };
    expect((await pedir('/tarjetas', { token: ana })).status).toBe(200);
    expect((await pedir('/tarjetas', { token: ana, body: tarjeta })).status).toBe(403);
    await pedir('/administracion/usuarios/2', { token: admin, method: 'PATCH', body: { Bloqueados: [] } });
    expect((await pedir('/tarjetas', { token: ana, body: tarjeta })).status).toBe(201);
  });

  it('cerrar la sesion o bloquear a la persona corta el acceso al instante', async () => {
    const sesion = accesos.filas.findLast((a) => a.UsuarioId === 2 && a.Resultado === 'INGRESO')!.Id;
    expect((await pedir(`/administracion/sesiones/${sesion}/cerrar`, { token: admin, method: 'POST' })).status).toBe(200);
    expect((await pedir('/auth/perfil', { token: ana })).status).toBe(401);
    ana = (await entrar('Ana')).json.accessToken;
    expect((await pedir('/administracion/usuarios/2', { token: admin, method: 'PATCH', body: { Estado: 'B' } })).status).toBe(200);
    expect((await pedir('/auth/perfil', { token: ana })).status).toBe(401);
    expect((await entrar('Ana')).json.message).toContain('bloqueado');
    // El administrador no puede quitarse el acceso a si mismo
    expect((await pedir('/administracion/usuarios/1', { token: admin, method: 'PATCH', body: { Rol: 'U' } })).status).toBe(409);
    expect((await pedir('/auth/salir', { token: admin, method: 'POST' })).status).toBe(200);
    expect((await pedir('/administracion', { token: admin })).status).toBe(401);
  });

  it('Google: verifica el token, pide la cuenta y entra cuando la aceptan', async () => {
    expect((await pedir('/auth/config')).json).toEqual({ google: 'mi-app' });
    const luis = { email: 'luis@ejemplo.test', email_verified: true, name: 'Luis' };
    const google = async (t: Promise<string>) => pedir('/auth/google', { body: { Token: await t } });
    expect((await google(firmar(luis, 'otra-app'))).status).toBe(401);
    expect((await google(firmar({ ...luis, email_verified: false }))).status).toBe(403);
    expect(usuarios.filas).toHaveLength(2);
    expect((await google(firmar(luis))).json.message).toContain('Solicitud enviada');
    expect(usuarios.filas[2]).toMatchObject({ Email: luis.email, Nombre: 'Luis', Estado: 'P' });
    Object.assign(usuarios.filas[2], { Estado: 'A' });
    expect((await google(firmar(luis))).json.user.nombre).toBe('Luis');
  });

  it('el administrador crea, corrige y elimina cuentas', async () => {
    admin = (await entrar('Jefe')).json.accessToken;
    const nueva = { ...cuenta('Rosa'), Rol: 'U', Bloqueados: ['reportes'] };
    const crear = (body: object) => pedir('/administracion/usuarios', { token: admin, body });
    const { status, json: { Id } } = await crear(nueva);
    expect(status).toBe(201);
    expect((await crear(nueva)).status).toBe(409); // el correo ya existe
    expect((await crear({ ...nueva, Email: 'otra@ejemplo.test', Password: '123' })).status).toBe(400);
    const rosa = (await entrar('Rosa')).json.accessToken; // entra sin esperar aprobacion
    expect((await pedir('/auth/perfil', { token: rosa })).json).toMatchObject({ nombre: 'Rosa', bloqueados: ['reportes'] });
    expect((await pedir('/administracion/usuarios', { token: rosa, body: { ...nueva, Email: 'x@ejemplo.test' } })).status).toBe(403);

    const cambiar = (id: number, body: object) => pedir(`/administracion/usuarios/${id}`, { token: admin, method: 'PATCH', body });
    expect((await cambiar(Id, { Email: cuenta('Jefe').Email })).status).toBe(409);
    expect((await cambiar(Id, { Nombre: 'Rosa Luz', Email: nueva.Email })).status).toBe(200);
    expect((await pedir('/auth/perfil', { token: rosa })).json.nombre).toBe('Rosa Luz');
    expect((await cambiar(Id, { Password: 'otra-clave' })).status).toBe(200); // cierra lo que tenia abierto
    expect((await pedir('/auth/perfil', { token: rosa })).status).toBe(401);
    expect((await entrar('Rosa')).status).toBe(401);
    expect((await cambiar(1, { Nombre: 'Jefa' })).status).toBe(200); // lo suyo: el nombre si, el acceso no
    expect((await cambiar(1, { Password: 'otra-clave' })).status).toBe(409);
    expect((await cambiar(99, { Nombre: 'Nadie' })).status).toBe(404);

    const eliminar = (ruta: string) => pedir(`/administracion/${ruta}`, { token: admin, method: 'DELETE' });
    expect((await eliminar('usuarios/1')).status).toBe(409);
    boletas.countBy.mockResolvedValueOnce(2);
    expect((await eliminar(`usuarios/${Id}`)).json.message).toContain('Bloquéela');
    vi.spyOn(usuarios, 'delete').mockRejectedValueOnce(Object.assign(new Error('FK'), { number: 547 }));
    expect((await eliminar(`usuarios/${Id}`)).status).toBe(409);
    expect(usuarios.filas.some((u) => u.Id === Id)).toBe(true);
    expect((await eliminar(`usuarios/${Id}`)).status).toBe(200);
    expect(usuarios.filas.some((u) => u.Id === Id)).toBe(false);
    expect((await eliminar(`usuarios/${Id}`)).status).toBe(404);

    const { sesionActual } = (await pedir('/administracion', { token: admin })).json;
    expect((await eliminar(`ingresos/${sesionActual}`)).status).toBe(409); // sigue abierta
    expect((await eliminar('ingresos/1')).status).toBe(200);
    expect(accesos.filas.some((a) => a.Id === 1)).toBe(false);
  });

  it('cada persona cambia su nombre y su contrasena, y cierra sus otras sesiones', async () => {
    expect((await pedir('/administracion/usuarios', { token: admin, body: { ...cuenta('Luz'), Rol: 'U', Bloqueados: [] } })).status).toBe(201);
    const [una, otra] = [(await entrar('Luz')).json.accessToken, (await entrar('Luz')).json.accessToken];
    const viva = async (token: string) => (await pedir('/auth/perfil', { token })).status;
    expect((await pedir('/auth/perfil', { token: una, method: 'PATCH', body: { Nombre: ' Luz Demo ', Rol: 'A' } })).json).toEqual({ nombre: 'Luz Demo' });
    expect((await pedir('/auth/perfil', { token: otra })).json).toMatchObject({ nombre: 'Luz Demo', admin: false });
    expect((await pedir('/auth/perfil', { token: una, method: 'PATCH', body: { Nombre: ' ' } })).status).toBe(400);

    const sesiones = (await pedir('/auth/sesiones', { token: una })).json as unknown as { Id: number; Actual: boolean }[];
    expect(sesiones.map((s) => s.Actual)).toEqual([false, true]);
    expect(JSON.stringify(sesiones)).not.toContain('Ip');
    const ajena = accesos.filas.find((a) => a.UsuarioId === 1 && a.Resultado === 'INGRESO' && !a.CerradaEn)!.Id;
    expect((await pedir('/auth/sesiones/cerrar', { token: una, body: { Id: ajena } })).status).toBe(404);
    expect(await viva(admin)).toBe(200);
    expect((await pedir('/auth/sesiones/cerrar', { token: una, body: {} })).json).toEqual({ cerradas: 1 });
    expect([await viva(una), await viva(otra)]).toEqual([200, 401]);

    const tercera = (await entrar('Luz')).json.accessToken;
    const clave = (Actual: string, Nueva: string) => pedir('/auth/clave', { token: una, body: { Actual, Nueva } });
    expect((await clave('no-es-esta', 'clave-nueva-demo')).status).toBe(400);
    expect(accesos.filas.at(-1)).toMatchObject({ Resultado: 'CLAVE' });
    expect((await clave(cuenta('Luz').Password, '123')).status).toBe(400);
    expect((await clave(cuenta('Luz').Password, 'clave-nueva-demo')).status).toBe(200);
    expect([await viva(una), await viva(tercera)]).toEqual([200, 401]);
    expect((await entrar('Luz')).status).toBe(401);
    expect((await pedir('/auth/login', { body: { Email: cuenta('Luz').Email, Password: 'clave-nueva-demo' } })).status).toBe(201);
    usuarios.filas.pop();
  });

  it('volver a ingresar desde el mismo equipo no suma otra sesion', async () => {
    expect((await pedir('/administracion/usuarios', { token: admin, body: { ...cuenta('Sol'), Rol: 'U', Bloqueados: [] } })).status).toBe(201);
    const desde = async (Equipo?: string) => (await pedir('/auth/login', { body: { Email: cuenta('Sol').Email, Password: cuenta('Sol').Password, Equipo } })).json.accessToken as string;
    const abiertas = async (token: string) => ((await pedir('/auth/sesiones', { token })).json as unknown as object[]).length;
    const [pc, celular] = ['a'.repeat(32), 'b'.repeat(32)];
    await desde(); await desde(); // de antes de reconocer equipos, con el mismo navegador
    const uno = await desde(pc);
    expect(await abiertas(uno)).toBe(1);
    const otro = await desde(celular);
    expect(await abiertas(otro)).toBe(2); // mismo navegador, pero otro equipo
    const dos = await desde(pc);
    expect(await abiertas(dos)).toBe(2);
    expect((await pedir('/auth/perfil', { token: uno })).status).toBe(401); // la reemplazo la nueva
    expect((await pedir('/auth/perfil', { token: otro })).status).toBe(200);
    expect((await pedir('/auth/perfil', { token: admin })).status).toBe(200); // lo de otra persona no se toca
    expect((await pedir('/auth/login', { body: { Email: cuenta('Sol').Email, Password: cuenta('Sol').Password, Equipo: '<x>' } })).status).toBe(400);
    expect(JSON.stringify((await pedir('/administracion', { token: admin })).json.usuarios)).not.toContain(pc);
    vi.spyOn(accesos, 'update').mockRejectedValueOnce(Object.assign(new Error('Invalid column'), { number: 207 })); // sin 023
    expect(await desde(pc)).toBeTruthy();
    usuarios.filas.pop();
  });

  it('pedir una cuenta que ya existe responde lo mismo y no la cambia', async () => {
    const antes = { ...usuarios.filas[0] };
    const r = await pedir('/auth/registro', { body: { ...cuenta('Jefe'), Nombre: 'Otro', Password: 'otra-clave-larga' } });
    expect([r.status, r.json]).toEqual([201, { pendiente: true }]);
    expect(usuarios.filas).toHaveLength(3);
    expect(usuarios.filas[0]).toMatchObject({ Nombre: antes.Nombre, PasswordHash: antes.PasswordHash });
    expect((await pedir('/auth/registro', { body: { ...cuenta('Eva'), Password: '1234567' } })).status).toBe(400); // minimo 8
  });

  it('limita los intentos por cuenta, exista o no el correo', async () => {
    for (const Email of [cuenta('Jefe').Email, 'nadie@ejemplo.test']) {
      const estados: number[] = [];
      for (let i = 0; i < 7; i++) estados.push((await pedir('/auth/login', { body: { Email: i % 2 ? Email : Email.toUpperCase(), Password: `no-es-${i}-esta` } })).status);
      expect(estados, Email).toEqual([401, 401, 401, 401, 401, 401, 429]);
    }
    const r = await entrar('Jefe'); // ni con la correcta hasta que pase el tiempo
    expect([r.status, r.json.message]).toEqual([429, 'Demasiados intentos. Espere 15 minutos e intente otra vez.']);
  });

  it('sin el script 010 no crea cuentas', async () => {
    vi.spyOn(usuarios, 'find').mockRejectedValueOnce(Object.assign(new Error('Invalid column'), { number: 207 }));
    const r = await pedir('/auth/registro', { body: cuenta('Eva') });
    expect([r.status, r.json.message]).toEqual([503, NO_DISPONIBLE]);
    expect(usuarios.filas).toHaveLength(3);
  });
});
