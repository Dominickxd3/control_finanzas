import { IsEmail, IsString, MinLength } from 'class-validator';

/* ============================================================================
   DTO: LOGIN
============================================================================ */

export class LoginDto {
  @IsEmail({}, { message: 'El email no es valido' })
  Email: string;

  @IsString({ message: 'La contrasena es obligatoria' })
  @MinLength(6, { message: 'La contrasena debe tener al menos 6 caracteres' })
  Password: string;
}