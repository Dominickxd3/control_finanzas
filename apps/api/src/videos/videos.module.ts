import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule } from '../events/events.module';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { VideoAyuda, VideoVisto } from './entities/video.entity';
import { VideosController } from './videos.controller';
import { VideosService } from './videos.service';

@Module({
  imports: [TypeOrmModule.forFeature([VideoAyuda, VideoVisto]), UsuariosModule, EventsModule],
  controllers: [VideosController],
  providers: [VideosService],
})
export class VideosModule {}
