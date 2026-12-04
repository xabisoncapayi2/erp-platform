import { Controller, Get, Param } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  async getInventory(@CurrentTenant() tenantId: string) {
    return this.inventoryService.getInventory(tenantId);
  }

  @Get('movements/:productId')
  async getProductMovements(
    @CurrentTenant() tenantId: string,
    @Param('productId') productId: string,
  ) {
    return this.inventoryService.getMovementsForProduct(productId, tenantId);
  }
}
