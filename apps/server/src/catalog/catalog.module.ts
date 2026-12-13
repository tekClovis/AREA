import { Module } from '@nestjs/common';
import { PROVIDERS } from '../connections/connections.service';
import { integrations } from '../integrations/integrations';
import { buildCatalog } from './catalog';
import { CATALOG, CatalogController } from './catalog.controller';

@Module({
  controllers: [CatalogController],
  providers: [
    { provide: PROVIDERS, useValue: integrations },
    { provide: CATALOG, useFactory: buildCatalog, inject: [PROVIDERS] },
  ],
})
export class CatalogModule {}
