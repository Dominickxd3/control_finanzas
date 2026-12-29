import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { CambiosInterceptor } from './cambios.interceptor';

@Module({
  controllers: [EventsController],
  exports: [EventsService],
  providers: [EventsService, { provide: APP_INTERCEPTOR, useClass: CambiosInterceptor }],
})
export class EventsModule {}
