import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { plano, type ImportacionInput, type Plantilla } from '@cf/shared';
import { exigirScript, faltaColumna } from '../common/columna';
import { Limite } from '../common/limite';
import { Importacion } from './entities/importacion.entity';
import { PlantillaBoleta } from './entities/plantilla.entity';

const SCRIPT = '025_importaciones.sql';
const DIA = 86_400_000;
const GUARDA_DIAS = 90;
const MAXIMO = 1000;

/** Como salieron las lecturas de archivos y las plantillas de boletas que un administrador agrega. */
@Injectable()
export class ImportacionesService {
  private readonly log = new Logger('Importaciones');
  /** Nadie puede llenar la tabla */
  private readonly porPersona = new Limite(100, 60 * 60_000);
  private readonly limpieza = new Limite(1, DIA);

  constructor(
    @InjectRepository(Importacion) private readonly repo: Repository<Importacion>,
    @InjectRepository(PlantillaBoleta) private readonly plantillasRepo: Repository<PlantillaBoleta>,
  ) {}

  /** Nunca falla: no anotarlo no debe molestar a quien importa. */
  async anotar(UsuarioId: number, d: ImportacionInput): Promise<void> {
    if (this.porPersona.gastar(String(UsuarioId))) return;
    try {
      await this.repo.save(this.repo.create({ UsuarioId, ...d }));
      if (!this.limpieza.gastar('')) await this.repo.delete({ Fecha: LessThan(new Date(Date.now() - GUARDA_DIAS * DIA)) });
    } catch (e) {
      if (!faltaColumna(e)) this.log.warn(`No se pudo anotar una importación: ${(e as Error).name}`);
    }
  }

  /** `Disponible: false` si falta el script 025. */
  async ver(): Promise<{ Disponible: boolean; Importaciones: Importacion[] }> {
    try {
      return { Disponible: true, Importaciones: await this.repo.find({ order: { Id: 'DESC' }, take: MAXIMO }) };
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return { Disponible: false, Importaciones: [] };
    }
  }

  async plantillas(): Promise<PlantillaBoleta[]> {
    try {
      return await this.plantillasRepo.find({ order: { Empresa: 'ASC' } });
    } catch (e) {
      if (!faltaColumna(e)) throw e;
      return []; // sin el script, se lee con el diccionario general
    }
  }

  async guardar(id: number | null, d: Plantilla): Promise<PlantillaBoleta> {
    const todas = await this.plantillasRepo.find().catch((e) => exigirScript(e, SCRIPT));
    if (id !== null && !todas.some((p) => p.Id === id)) throw new NotFoundException('La plantilla ya no existe');
    const igual = todas.find((p) => p.Id !== id && (plano(p.Empresa) === plano(d.Empresa) || plano(p.Detecta) === plano(d.Detecta)));
    if (igual) throw new ConflictException(`Ya hay una plantilla para ${igual.Empresa}`);
    return this.plantillasRepo.save(this.plantillasRepo.create({ ...(id === null ? {} : { Id: id }), ...d }));
  }

  async eliminar(id: number): Promise<void> {
    await this.plantillasRepo.delete({ Id: id }).catch((e) => exigirScript(e, SCRIPT));
  }
}
