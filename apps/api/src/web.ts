import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/**
 * En el servidor, la API entrega tambien la web ya compilada: una sola direccion y un solo servicio.
 * En desarrollo la web va aparte (Vite), asi que sin su carpeta compilada no hace nada.
 */
export async function servirWeb(app: NestFastifyApplication, carpeta: string): Promise<boolean> {
  if (!existsSync(join(carpeta, 'index.html'))) return false;
  const servidor = app.getHttpAdapter().getInstance();
  await app.register(fastifyStatic, { root: carpeta, serve: false, cacheControl: false });
  servidor.get('/*', (req, reply) => {
    const ruta = req.url.split('?')[0];
    if (/^\/api(?:\/|$)/.test(ruta)) return reply.code(404).send({ statusCode: 404, message: 'No existe esa dirección' });
    // Lo que tiene extension es un archivo; lo demas es una pantalla de la app
    const archivo = /\.[a-z0-9]+$/i.test(ruta) ? decodeURIComponent(ruta.slice(1)) : 'index.html';
    // Los de assets cambian de nombre en cada version; el resto se revisa siempre para no quedarse con una anterior
    return reply.header('Cache-Control', archivo.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache').sendFile(archivo);
  });
  return true;
}
