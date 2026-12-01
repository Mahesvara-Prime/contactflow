import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HunterService } from './hunter.service';
import { ScoringService } from './scoring.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [AuthModule],
  controllers: [SearchController],
  providers: [SearchService, ScoringService, HunterService],
})
export class SearchModule {}
