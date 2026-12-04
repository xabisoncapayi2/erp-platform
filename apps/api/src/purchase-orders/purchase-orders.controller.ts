import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  CreatePurchaseOrderDto,
  PurchaseOrdersService,
  ReceivePurchaseOrderDto,
} from './purchase-orders.service';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';

@Controller('purchase-orders')
export class PurchaseOrdersController {
  constructor(private readonly purchaseOrdersService: PurchaseOrdersService) {}

  @Post()
  async create(
    @CurrentTenant() tenantId: string,
    @Body() body: CreatePurchaseOrderDto,
  ) {
    return this.purchaseOrdersService.create(tenantId, body);
  }

  @Get()
  async findAll(@CurrentTenant() tenantId: string) {
    return this.purchaseOrdersService.findAll(tenantId);
  }

  @Get(':id')
  async findOne(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return this.purchaseOrdersService.findOne(tenantId, id);
  }

  @Patch(':id/status')
  async updateStatus(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string,
    @Body() body: { status: string },
  ) {
    return this.purchaseOrdersService.updateStatus(id, body.status, tenantId);
  }

  @Post(':id/cancel')
  async cancelOrder(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string,
  ) {
    return this.purchaseOrdersService.cancelOrder(id, tenantId);
  }

  @Post(':id/receive')
  async receiveOrder(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string,
    @Body() body: ReceivePurchaseOrderDto,
  ) {
    return this.purchaseOrdersService.receiveOrder(id, tenantId, body);
  }
}
