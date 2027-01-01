import { Controller, Get, Param, ParseIntPipe, Post, Query, Body, UseGuards } from '@nestjs/common';
import { categoriaSchema, tipoSchema, type CategoriaInput } from '@cf/shared';
import { AdministradorGuard } from '../accesos/administrador.guard';
import { ZodPipe } from '../common/pipes/zod.pipe';
import { CategoriasService } from './categorias.service';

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
  listar(@Query('tipo', new ZodPipe(tipoSchema.optional())) tipo?: 'I' | 'G') {
    return this.categoriasService.listar(tipo);
  }

  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.categoriasService.obtener(id);
  }

  /** El catalogo es de todos: solo lo cambia un administrador */
  @Post()
  @UseGuards(AdministradorGuard)
  crear(@Body(new ZodPipe(categoriaSchema)) dto: CategoriaInput) {
    return this.categoriasService.crear(dto);
  }
}