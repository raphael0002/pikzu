import { ExperimentController, ExperimentService } from './experiments.js';
import { UnifiedSearch } from './unified-search.js';
import { BookLookup } from './book-lookup.js';
import { Module } from '@nestjs/common';
import { ColdStorage } from './cold-storage.js';
import { SemanticIndex } from './semantic.js';
import { LearnedRanker } from './ranker.js';
import { ListingArchive } from './listing-archive.js';
import { HashtagService } from './hashtag.service.js';
import { TrustSafetyModule } from '../trust-safety/trust-safety.module.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogEvents } from './catalog.events.js';
import { CategoryService } from './category.service.js';
import { FeedService } from './feed.service.js';
import { ListingPresenter } from './listing.presenter.js';
import { ListingService } from './listing.service.js';
import { SellerService } from './seller.service.js';

@Module({
  imports: [TrustSafetyModule],
  controllers: [CatalogController, ExperimentController],
  providers: [
    ExperimentService,
    ListingArchive,
    ColdStorage,
    SemanticIndex,
    LearnedRanker,
    HashtagService,
    CategoryService,
    BookLookup,
    UnifiedSearch,
    ListingPresenter,
    SellerService,
    ListingService,
    FeedService,
    CatalogEvents,
  ],
  exports: [
    ListingArchive,
    ColdStorage,
    LearnedRanker,
    CategoryService,
    ListingService,
    ListingPresenter,
    SellerService,
  ],
})
export class CatalogModule {}
