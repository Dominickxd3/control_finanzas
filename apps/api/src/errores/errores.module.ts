import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RegistroError } from './entities/registro-error.entity';
import { ErroresController } from './errores.controller';
import { ErroresFilter } from './errores.filter';
import { ErroresService } from './errores.service';

@Module({
  imports: [TypeOrmModule.forFeature([RegistroError])],
  controllers: [ErroresController],
  providers: [ErroresService, { provide: APP_FILTER, useClass: ErroresFilter }],
})
export class ErroresModule {}
