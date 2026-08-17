import { Controller, Get, Param, ParseIntPipe, Post, Query, Body } from '@nestjs/common';
import { CategoriasService } from './categorias.service';
import { CrearCategoriaDto } from './dto/crear-categoria.dto';

/* ============================================================================
   CATEGORIAS CONTROLLER - /api/categorias
   ----------------------------------------------------------------------------
   - GET /categorias           : todas (opcional ?tipo=I|G)
   - GET /categorias/:id       : una categoria
   - POST /categorias          : crear categoria del catalogo global
============================================================================ */

@Controller('categorias')
export class CategoriasController {
  constructor(private readonly categoriasService: CategoriasService) {}

  @Get()
  listar(@Query('tipo') tipo?: 'I' | 'G') {
    return this.categoriasService.listar(tipo);
  }

  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.categoriasService.obtener(id);
  }

  @Post()
  crear(@Body() dto: CrearCategoriaDto) {
    return this.categoriasService.crear(dto);
  }
}