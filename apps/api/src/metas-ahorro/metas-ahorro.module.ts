import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetaAhorro } from './entities/meta-ahorro.entity';
import { MetasAhorroService } from './metas-ahorro.service';
import { MetasAhorroController } from './metas-ahorro.controller';

@Module({
  imports: [TypeOrmModule.forFeature([MetaAhorro])],
  controllers: [MetasAhorroController],
  providers: [MetasAhorroService],
  exports: [MetasAhorroService],
})
export class MetasAhorroModule {}