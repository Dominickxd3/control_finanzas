/* ============================================================================
   INTERFACES DE AUTENTICACION
============================================================================ */

/** Payload firmado dentro del JWT. */
export interface JwtPayload {
  sub: number; // Id del usuario
  email: string;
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