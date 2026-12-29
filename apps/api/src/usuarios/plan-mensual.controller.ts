import { Body, Controller, Get, Put } from '@nestjs/common';
import { planMensualSchema, type PlanMensualInput } from '@cf/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodPipe } from '../common/pipes/zod.pipe';
import type { Usuario } from './entities/usuario.entity';
import { UsuariosService } from './usuarios.service';

/* /api/plan-mensual: sueldo, descuentos, neto del mes y lo maximo que quiere gastar cada mes. No son movimientos. */
@Controller('plan-mensual')
export class PlanMensualController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  ver(@CurrentUser() usuario: Usuario) {
    return this.usuarios.planMensual(usuario.Id);
  }

  @Put()
  async guardar(@CurrentUser() usuario: Usuario, @Body(new ZodPipe(planMensualSchema)) dto: PlanMensualInput) {
    await this.usuarios.guardarPlanMensual(usuario.Id, dto);
    return this.usuarios.planMensual(usuario.Id);
  }
}
