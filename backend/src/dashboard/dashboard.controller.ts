import { Controller, Get } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Usuario } from '../usuarios/entities/usuario.entity';

/* ============================================================================
   DASHBOARD CONTROLLER - /api/dashboard
   ----------------------------------------------------------------------------
   GET /dashboard/resumen : resumen completo del usuario autenticado
============================================================================ */

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('resumen')
  resumen(@CurrentUser() usuario: Usuario) {
    return this.dashboardService.resumen(usuario.Id);
  }
}