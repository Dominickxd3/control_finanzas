import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Categoria } from './entities/categoria.entity';
import { CrearCategoriaDto } from './dto/crear-categoria.dto';

/* ============================================================================
   CATEGORIAS SERVICE
   ----------------------------------------------------------------------------
   Catalogo global (compartido por todos los usuarios).
============================================================================ */

@Injectable()
export class CategoriasService {
  constructor(
    @InjectRepository(Categoria)
    private readonly categoriasRepository: Repository<Categoria>,
  ) {}

  /** Lista todas las categorias, opcionalmente filtradas por tipo. */
  listar(tipo?: 'I' | 'G'): Promise<Categoria[]> {
    const where = tipo ? { Tipo: tipo } : {};
    return this.categoriasRepository.find({
      where,
      order: { Tipo: 'ASC', Nombre: 'ASC' },
    });
  }

  /** Busca una categoria por Id (lanza 404 si no existe). */
  async obtener(id: number): Promise<Categoria> {
    const categoria = await this.categoriasRepository.findOneBy({ Id: id });
    if (!categoria) {
      throw new NotFoundException('Categoria no encontrada');
    }
    return categoria;
  }

  crear(dto: CrearCategoriaDto): Promise<Categoria> {
    const categoria = this.categoriasRepository.create(dto);
    return this.categoriasRepository.save(categoria);
  }
}