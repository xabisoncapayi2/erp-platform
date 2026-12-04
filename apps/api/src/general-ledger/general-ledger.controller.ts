import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { GeneralLedgerService } from './general-ledger.service';
import { CreateGlEntryDto } from './dto/create-gl-entry.dto';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';

@Controller('general-ledger')
export class GeneralLedgerController {
  constructor(private readonly glService: GeneralLedgerService) {}

  @Post('entries')
  @HttpCode(HttpStatus.CREATED)
  async createEntry(
    @CurrentTenant() tenantId: string,
    @Body() dto: CreateGlEntryDto,
  ) {
    return this.glService.createEntry(tenantId, dto);
  }

  @Get('trial-balance')
  async getTrialBalance(@CurrentTenant() tenantId: string) {
    return this.glService.getTrialBalance(tenantId);
  }
}
