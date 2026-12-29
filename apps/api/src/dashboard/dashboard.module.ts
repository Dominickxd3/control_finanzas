import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Transaccion } from '../transacciones/entities/transaccion.entity';
import { MetaAhorro } from '../metas-ahorro/entities/meta-ahorro.entity';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Transaccion, MetaAhorro])],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}