import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { pagoTarjetaSchema, type PagoTarjetaInput } from '@cf/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from '../usuarios/entities/usuario.entity';
import { BuzonService } from './buzon.service';

/* /api/buzon: avisos del banco del usuario y su direccion de reenvio. */
@Controller('buzon')
export class BuzonController {
  constructor(private readonly buzon: BuzonService) {}

  @Get()
  async ver(@CurrentUser() usuario: Usuario) {
    const estado = await this.buzon.estado(usuario.Id);
    // Con esa direccion se registran gastos en su cuenta, y el enlace vincula su Gmail: no son para el administrador
    return usuario.Soporte ? { ...estado, Direccion: null, Enlace: null } : estado;
  }

  @Post('leer')
  @HttpCode(200)
  leer(@CurrentUser() usuario: Usuario) {
    return this.buzon.leerAhora(usuario.Id);
  }

  /** Un pago de tarjeta anotado a mano */
  @Post('pagos')
  anotarPago(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(pagoTarjetaSchema)) dto: PagoTarjetaInput) {
    return this.buzon.anotarPago(usuario.Id, dto);
  }

  @Delete('pagos/:id')
  quitarPago(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.buzon.quitarPago(usuario.Id, id);
  }
}
