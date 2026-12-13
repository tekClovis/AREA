import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { Public } from '../auth/public.decorator';
import { CatalogDto } from './catalog.schemas';

export const CATALOG = Symbol('CATALOG');

// The catalogue, at the root outside /api (docs/architecture/api.md §1).
@ApiTags('catalog')
@Controller()
export class CatalogController {
  constructor(@Inject(CATALOG) private readonly catalog: CatalogDto) {}

  @Public()
  @Get('about.json')
  @ZodResponse({ status: 200, type: CatalogDto })
  getCatalog(): CatalogDto {
    return this.catalog;
  }
}
