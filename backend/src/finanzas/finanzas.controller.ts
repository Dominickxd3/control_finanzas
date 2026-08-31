import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import { FinanzasService } from './finanzas.service';
import { CrearFuenteIngresoDto } from './dto/crear-fuente-ingreso.dto';
import { CrearGastoRecurrenteDto } from './dto/crear-gasto-recurrente.dto';
import { CrearPresupuestoDto } from './dto/crear-presupuesto.dto';
import { ConfigurarAhorroDto } from './dto/configurar-ahorro.dto';
import { SimularCompraDto } from './dto/simular-compra.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/* ============================================================================
   FINANZAS CONTROLLER - /api/finanzas
   ----------------------------------------------------------------------------
   Endpoints del "copiloto financiero". Todas las rutas exigen JWT y operan
   SOLO sobre los datos del usuario autenticado.
============================================================================ */

@Controller('finanzas')
export class FinanzasController {
  constructor(private readonly finanzasService: FinanzasService) {}

  /* ---------- Copiloto ---------- */

  @Get('resumen')
  resumen(@CurrentUser() usuario: Usuario) {
    return this.finanzasService.resumen(usuario.Id);
  }

  @Post('puedo-permitirme')
  poderPermitirse(@CurrentUser() usuario: Usuario, @Body() dto: SimularCompraDto) {
    return this.finanzasService.poderPermitirse(usuario.Id, dto);
  }

  /* ---------- Fuentes de ingreso ---------- */

  @Get('fuentes')
  listarFuentes(@CurrentUser() usuario: Usuario) {
    return this.finanzasService.listarFuentes(usuario.Id);
  }

  @Post('fuentes')
  crearFuente(@CurrentUser() usuario: Usuario, @Body() dto: CrearFuenteIngresoDto) {
    return this.finanzasService.crearFuente(usuario.Id, dto);
  }

  @Delete('fuentes/:id')
  eliminarFuente(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.finanzasService.eliminarFuente(usuario.Id, id);
  }

  /* ---------- Gastos recurrentes ---------- */

  @Get('gastos-recurrentes')
  listarGastos(@CurrentUser() usuario: Usuario) {
    return this.finanzasService.listarGastos(usuario.Id);
  }

  @Post('gastos-recurrentes')
  crearGasto(@CurrentUser() usuario: Usuario, @Body() dto: CrearGastoRecurrenteDto) {
    return this.finanzasService.crearGasto(usuario.Id, dto);
  }

  @Delete('gastos-recurrentes/:id')
  eliminarGasto(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.finanzasService.eliminarGasto(usuario.Id, id);
  }

  /* ---------- Presupuestos ---------- */

  @Get('presupuestos')
  listarPresupuestos(@CurrentUser() usuario: Usuario) {
    return this.finanzasService.listarPresupuestos(usuario.Id);
  }

  @Post('presupuestos')
  crearPresupuesto(@CurrentUser() usuario: Usuario, @Body() dto: CrearPresupuestoDto) {
    return this.finanzasService.crearPresupuesto(usuario.Id, dto);
  }

  @Delete('presupuestos/:id')
  eliminarPresupuesto(@CurrentUser() usuario: Usuario, @Param('id', ParseIntPipe) id: number) {
    return this.finanzasService.eliminarPresupuesto(usuario.Id, id);
  }

  /* ---------- Ahorro objetivo ---------- */

  @Get('ahorro')
  obtenerAhorro(@CurrentUser() usuario: Usuario) {
    return this.finanzasService.obtenerAhorro(usuario.Id);
  }

  @Put('ahorro')
  configurarAhorro(@CurrentUser() usuario: Usuario, @Body() dto: ConfigurarAhorroDto) {
    return this.finanzasService.configurarAhorro(usuario.Id, dto);
  }

  /* ---------- Cuentas ---------- */

  @Get('cuentas')
  listarCuentas(@CurrentUser() usuario: Usuario) {
    return this.finanzasService.listarCuentas(usuario.Id);
  }
}