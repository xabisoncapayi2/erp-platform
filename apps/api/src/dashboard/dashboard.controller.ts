import { Controller, Get, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';

@Controller('dashboard')
export class DashboardController {
  constructor(private dashboardService: DashboardService) {}

  @Get('summary')
  getSummary(
    @CurrentTenant() tenantId: string,
    @Query('role') role: string = 'MANAGER',
  ) {
    return this.dashboardService.getSummary(tenantId, role);
  }
}
