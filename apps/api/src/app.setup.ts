import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { demasiados, Limite, sinPuerto } from './common/limite';

const MINUTO = 60_000;
const INGRESO = /^\/api\/auth\/(?:login|google|registro|clave)$/;
/** Hacen mucho trabajo en cada llamada: leen el correo, envian mensajes o guardan cientos de filas */
const PESADAS = /^\/api\/(?:buzon\/leer|telegram\/enlace|correo-avisos|transacciones\/(?:importar|retirar|mover|clasificar|horas))$/;

/** Que puede cargar la pagina. Lo de Google es solo su boton de ingreso y YouTube, los videos de ayuda; los estilos en linea los usan los graficos y ventanas. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://accounts.google.com/gsi/",
  'frame-src https://accounts.google.com/gsi/ https://www.youtube-nocookie.com/embed/',
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
export const CABECERAS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups', // la ventana de Google
  'Permissions-Policy': 'camera=(), microphone=(), payment=(), geolocation=(self)',
};

/** Quien puede leer la API desde un navegador: la app publicada o, en desarrollo, este mismo equipo. */
export function origenes(produccion: boolean, url = ''): string[] | RegExp {
  if (!produccion) return /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
  return URL.canParse(url) ? [new URL(url).origin] : [];
}

/** Configuracion HTTP comun al arranque y a las pruebas. */
export function configurarApp(app: NestFastifyApplication): void {
  const produccion = process.env.NODE_ENV === 'production';
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: origenes(produccion, process.env.APP_URL?.trim()),
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE'],
  });

  app.getHttpAdapter().getInstance().addHook('onRequest', (req, reply, seguir) => {
    reply.headers(CABECERAS);
    if (produccion) reply.header('Strict-Transport-Security', 'max-age=31536000');
    if (req.url.startsWith('/api')) reply.header('Cache-Control', 'no-store'); // datos financieros: no quedan en el equipo
    seguir();
  });

  // Por direccion IP. Varias personas pueden compartirla (una oficina): el limite por usuario esta en el guard
  const limites = { ingreso: new Limite(20, 5 * MINUTO), pesadas: new Limite(30, MINUTO), cambios: new Limite(200, MINUTO), consultas: new Limite(600, MINUTO) };
  // preParsing corre despues de CORS y antes de leer el cuerpo: lo que se rechaza no cuesta nada
  app.getHttpAdapter().getInstance().addHook('preParsing', (req, reply, _cuerpo, seguir) => {
    const ruta = req.url.split('?')[0].toLowerCase().replace(/(?<=.)\/+$/, '');
    if (!/^\/api(?:\/|$)/.test(ruta)) return seguir();
    const consulta = req.method === 'GET' || req.method === 'HEAD';
    const grupo = consulta ? 'consultas' : INGRESO.test(ruta) ? 'ingreso' : PESADAS.test(ruta) ? 'pesadas' : 'cambios';
    const espera = limites[grupo].gastar(sinPuerto(req.ip));
    if (!espera) return seguir();
    const { message } = demasiados(grupo === 'ingreso' ? 'Demasiados intentos' : 'Demasiadas consultas seguidas', espera);
    void reply.code(429).header('Retry-After', espera).send({ statusCode: 429, message });
  });
}
