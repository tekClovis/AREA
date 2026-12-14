import { Module } from '@nestjs/common';
import { PROVIDERS } from '../connections/connections.service';
import { integrations } from '../integrations/integrations';
import type { Provider } from '../integrations/provider';
import { buildCatalog } from './catalog';
import { CATALOG, CatalogController } from './catalog.controller';
import en from './i18n/en.json';
import fr from './i18n/fr.json';

@Module({
  controllers: [CatalogController],
  providers: [
    { provide: PROVIDERS, useValue: integrations },
    {
      provide: CATALOG,
      useFactory: (providers: readonly Provider[]) =>
        buildCatalog(providers, { en, fr }),
      inject: [PROVIDERS],
    },
  ],
})
export class CatalogModule {}
