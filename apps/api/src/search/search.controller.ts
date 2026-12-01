import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { SearchRequestDto } from './dto/search-request.dto';
import { SearchService } from './search.service';

@Controller()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('health')
  health() {
    return { status: 'ok' };
  }

  @UseGuards(SessionAuthGuard)
  @Post('search')
  search(@Body() body: SearchRequestDto) {
    return this.searchService.search(
      body.company,
      body.title,
      body.role,
      body.domain,
      body.limit,
      body.personFirstName,
      body.personLastName,
      body.personFullName,
    );
  }
}
