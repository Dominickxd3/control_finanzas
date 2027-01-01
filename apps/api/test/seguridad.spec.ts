import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { CABECERAS, origenes } from '../src/app.setup';
import { AdministradorGuard } from '../src/accesos/administrador.guard';
import { secretoJwt } from '../src/auth/secreto';
import { CategoriasController } from '../src/categorias/categorias.controller';
import { exigirScript, NO_DISPONIBLE } from '../src/common/columna';

describe('seguridad', () => {
  it('los nombres de archivos de la base quedan en el servidor, no en la respuesta', () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    expect(() => exigirScript({ number: 208 }, '016_x.sql')).toThrow(NO_DISPONIBLE);
    expect(NO_DISPONIBLE).not.toMatch(/database|\.sql/);
    expect(log.mock.lastCall![0]).toContain('016_x.sql');
    log.mockRestore();
  });
  it('sin una llave propia no arranca', () => {
    const con = (v: string) => ({ get: () => v }) as unknown as ConfigService;
    expect(() => secretoJwt(con(''))).toThrow('JWT_SECRET');
    expect(() => secretoJwt(con('corta'))).toThrow('JWT_SECRET');
    expect(secretoJwt(con('una-llave-bien-larga'))).toBe('una-llave-bien-larga');
  });
  it('CORS: publicada solo su direccion; en desarrollo solo este equipo', () => {
    expect(origenes(true, 'https://app.ejemplo.test/')).toEqual(['https://app.ejemplo.test']);
    expect(origenes(true, '')).toEqual([]);
    const local = origenes(false) as RegExp;
    expect(['http://localhost:3000', 'http://127.0.0.1:3000', 'https://otro.test', 'http://localhost.otro.test'].map((o) => local.test(o))).toEqual([true, true, false, false]);
  });
  it('IIS pone en las pantallas las mismas cabeceras que la API', () => {
    const config = readFileSync(resolve(__dirname, '../../../iis/web.config'), 'utf8');
    for (const [nombre, valor] of Object.entries(CABECERAS)) expect(config).toContain(`<add name="${nombre}" value="${valor}" />`);
  });
  it('solo un administrador cambia el catalogo de categorias', () =>
    expect(Reflect.getMetadata('__guards__', CategoriasController.prototype.crear)).toEqual([AdministradorGuard]));
});
