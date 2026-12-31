import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { cambioTarjetaSchema, cuentasSchema, numerosAnterioresSchema, recargaSchema, tarjetaSchema, type CambioTarjetaInput, type CuentasInput, type NumerosAnterioresInput, type RecargaInput, type TarjetaInput } from '@cf/shared';
import { ZodPipe } from '../common/pipes/zod.pipe';
import { TarjetasService } from './tarjetas.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

@Controller('tarjetas')
export class TarjetasController {
  constructor(private readonly service: TarjetasService) {}

  @Get()
  listar(@CurrentUser() usuario: Usuario) {
    return this.service.listar(usuario.Id);
  }

  @Post()
  crear(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(tarjetaSchema)) dto: TarjetaInput) {
    return this.service.crear(usuario.Id, dto);
  }

  @Put(':id')
  actualizar(
    @CurrentUser() usuario: Usuario,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodPipe(tarjetaSchema)) dto: TarjetaInput,
  ) {
    return this.service.actualizar(usuario.Id, id, dto);
  }

  @Put(':id/numeros-anteriores')
  numerosAnteriores(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(numerosAnterioresSchema)) dto: NumerosAnterioresInput) {
    return this.service.numerosAnteriores(usuario.Id, id, dto.Numeros);
  }

  @Post(':id/cambios')
  cambiar(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(cambioTarjetaSchema)) dto: CambioTarjetaInput) {
    return this.service.cambiar(usuario.Id, id, dto);
  }

  @Delete(':id/cambios/:cambio')
  deshacerCambio(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number, @Param('cambio', ParseIntPipe) cambio: number) {
    return this.service.deshacerCambio(usuario.Id, id, cambio);
  }

  @Put(':id/cuentas')
  cuentas(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(cuentasSchema)) dto: CuentasInput) {
    return this.service.cuentas(usuario.Id, id, dto.Cuentas);
  }

  @Post(':id/recargar')
  @HttpCode(200)
  recargar(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(recargaSchema)) dto: RecargaInput) {
    return this.service.recargar(usuario.Id, id, dto.Monto);
  }

  @Delete(':id')
  eliminar(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.service.eliminar(usuario.Id, id);
  }
}
