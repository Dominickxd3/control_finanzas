import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

/* ============================================================================
   DTO: REGISTRO DE USUARIO
   ----------------------------------------------------------------------------
   Campos minimos para crear una cuenta. Password se hashea con bcryptjs en
   AuthService (nunca se persiste el texto plano).
============================================================================ */

export class RegistroDto {
  @IsString({ message: 'El nombre es obligatorio' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(100, { message: 'El nombre no puede exceder 100 caracteres' })
  Nombre: string;

  @IsEmail({}, { message: 'El email no es valido' })
  @MaxLength(255, { message: 'El email no puede exceder 255 caracteres' })
  Email: string;

  @IsString({ message: 'La contrasena es obligatoria' })
  @MinLength(6, { message: 'La contrasena debe tener al menos 6 caracteres' })
  Password: string;
}