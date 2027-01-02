/* ============================================================================
   INTERFACES DE AUTENTICACION
============================================================================ */

/** Payload firmado dentro del JWT. */
export interface JwtPayload {
  sub: number; // Id del usuario
  email: string;
  /** Accesos.Id: permite cerrar la sesion antes de que venza el token */
  sid?: number;
  /** Solo en modo soporte: quien mira (`sid` es su sesion) y su fila en Soportes */
  adm?: number;
  sop?: number;
}

/** Respuesta de login/registro hacia el frontend. */
export interface AuthResponse {
  accessToken: string;
  user: {
    id: number;
    nombre: string;
    email: string;
  };
}