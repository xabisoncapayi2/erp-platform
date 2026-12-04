import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  PurchaseOrder,
  PurchaseOrderLine,
  MovementReason,
  PurchaseOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface PurchaseOrderLineInput {
  productId: string;
  quantity?: number;
  qty?: number;
  quantityOrdered?: number;
  unitPrice?: number;
  price?: number;
  unitCost?: number;
  quantityReceived?: number;
}

export interface CreatePurchaseOrderDto {
  supplierId: string;
  warehouseId?: string;
  status?: PurchaseOrderStatus | string;
  items?: PurchaseOrderLineInput[];
  lines?: PurchaseOrderLineInput[];
  tenantId?: string;
}

export interface ReceivePurchaseOrderLineInput {
  purchaseOrderLineId?: string;
  productId?: string;
  lineId?: string;
  quantityReceived?: number;
  quantity?: number;
}

export interface ReceivePurchaseOrderDto {
  warehouseId?: string;
  tenantId?: string;
  items?: ReceivePurchaseOrderLineInput[];
  lines?: ReceivePurchaseOrderLineInput[];
}

type PurchaseOrderWithLines = PurchaseOrder & { lines: PurchaseOrderLine[] };

@Injectable()
export class PurchaseOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  private resolveTenantId(explicit?: string, fromDto?: string): string {
    const tenantId = explicit || fromDto;
    if (!tenantId) {
      throw new BadRequestException('tenantId is required');
    }
    return tenantId;
  }

  private formatPo(po: PurchaseOrderWithLines | null) {
    if (!po) return null;
    return {
      ...po,
      lines: po.lines.map((line) => ({
        ...line,
        unitCost: Number(line.unitCost),
        unitPrice: Number(line.unitCost),
        price: Number(line.unitCost),
        cost: Number(line.unitCost),
        quantityOrdered: line.quantityOrdered,
        quantity: line.quantityOrdered,
        qty: line.quantityOrdered,
        quantityReceived: line.quantityReceived,
      })),
    };
  }

  async create(
    tenantIdOrDto: string | CreatePurchaseOrderDto,
    optionalDto?: CreatePurchaseOrderDto,
  ) {
    const dto =
      typeof tenantIdOrDto === 'string'
        ? (optionalDto ?? ({} as CreatePurchaseOrderDto))
        : tenantIdOrDto;
    const tenantId = this.resolveTenantId(
      typeof tenantIdOrDto === 'string' ? tenantIdOrDto : undefined,
      dto.tenantId,
    );

    if (!dto.supplierId) {
      throw new BadRequestException('supplierId is required');
    }

    const rawLines = dto.items ?? dto.lines ?? [];
    const normalizedLines = rawLines.map((item) => {
      const quantityOrdered = Number(
        item.quantityOrdered ?? item.quantity ?? item.qty ?? 1,
      );
      const unitCost = Number(
        item.unitCost ?? item.unitPrice ?? item.price ?? 0,
      );
      if (!item.productId || quantityOrdered <= 0) {
        throw new BadRequestException(
          'Each purchase order line requires a valid productId and positive quantity',
        );
      }
      return {
        productId: item.productId,
        quantityOrdered,
        unitCost: new Prisma.Decimal(unitCost),
        quantityReceived: Number(item.quantityReceived ?? 0),
      };
    });

    const requestedStatus = (dto.status ?? PurchaseOrderStatus.DRAFT)
      .toString()
      .toUpperCase();
    const status =
      requestedStatus in PurchaseOrderStatus
        ? (requestedStatus as PurchaseOrderStatus)
        : PurchaseOrderStatus.DRAFT;

    const po = await this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        supplierId: dto.supplierId,
        warehouseId: dto.warehouseId ?? null,
        status,
        ...(normalizedLines.length > 0
          ? { lines: { create: normalizedLines } }
          : {}),
      },
      include: { lines: true },
    });

    return this.formatPo(po);
  }

  async findAll(tenantId: string) {
    const resolvedTenantId = this.resolveTenantId(tenantId);
    const orders = await this.prisma.purchaseOrder.findMany({
      where: { tenantId: resolvedTenantId },
      include: { lines: true },
      orderBy: { createdAt: 'desc' },
    });
    return orders.map((po) => this.formatPo(po));
  }

  async findOne(idOrTenant: string, optionalId?: string) {
    const tenantId = optionalId ? idOrTenant : undefined;
    const id = optionalId ?? idOrTenant;

    const po = await this.prisma.purchaseOrder.findFirst({
      where: tenantId ? { id, tenantId } : { id },
      include: { lines: true },
    });

    return this.formatPo(po);
  }

  async updateStatus(
    id: string,
    status: PurchaseOrderStatus | string,
    tenantId?: string,
  ) {
    const existing = await this.prisma.purchaseOrder.findFirst({
      where: tenantId ? { id, tenantId } : { id },
    });
    if (!existing) {
      throw new NotFoundException(`Purchase order ${id} not found`);
    }

    const normalized = status.toString().toUpperCase();
    if (!(normalized in PurchaseOrderStatus)) {
      throw new BadRequestException(`Invalid purchase order status: ${status}`);
    }

    const updated = await this.prisma.purchaseOrder.update({
      where: { id: existing.id },
      data: { status: normalized as PurchaseOrderStatus },
      include: { lines: true },
    });
    return this.formatPo(updated);
  }

  async submit(id: string, tenantId?: string) {
    return this.updateStatus(id, PurchaseOrderStatus.SUBMITTED, tenantId);
  }

  async cancelOrder(id: string, tenantId: string) {
    const resolvedTenantId = this.resolveTenantId(tenantId);
    const existing = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId: resolvedTenantId },
    });
    if (!existing) {
      throw new NotFoundException(`Purchase order ${id} not found`);
    }
    if (existing.status === PurchaseOrderStatus.RECEIVED) {
      throw new BadRequestException(
        'Cannot cancel a purchase order that has already been received',
      );
    }

    return this.updateStatus(id, PurchaseOrderStatus.CANCELLED, resolvedTenantId);
  }

  async receiveOrder(
    id: string,
    tenantIdOrDto?: string | ReceivePurchaseOrderDto,
    dtoParam?: string | ReceivePurchaseOrderDto,
  ) {
    let tenantId = typeof tenantIdOrDto === 'string' ? tenantIdOrDto : undefined;
    let warehouseId = typeof dtoParam === 'string' ? dtoParam : undefined;
    let payload: ReceivePurchaseOrderDto | undefined;

    if (typeof tenantIdOrDto === 'object' && tenantIdOrDto !== null) {
      payload = tenantIdOrDto;
    } else if (typeof dtoParam === 'object' && dtoParam !== null) {
      payload = dtoParam;
    }

    if (payload) {
      tenantId = tenantId ?? payload.tenantId;
      warehouseId = warehouseId ?? payload.warehouseId;
    }

    const items = payload?.items ?? payload?.lines;

    return this.prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findFirst({
        where: tenantId ? { id, tenantId } : { id },
        include: { lines: true },
      });

      if (!po) {
        throw new NotFoundException(`Purchase order ${id} not found`);
      }
      if (po.status === PurchaseOrderStatus.CANCELLED) {
        throw new BadRequestException('Cannot receive a cancelled purchase order');
      }

      const targetTenantId = po.tenantId;
      let targetWarehouseId = warehouseId ?? po.warehouseId ?? undefined;

      if (!targetWarehouseId) {
        const defaultWh = await tx.warehouse.findFirst({
          where: { tenantId: targetTenantId },
        });
        if (defaultWh) {
          targetWarehouseId = defaultWh.id;
        }
      }

      for (const line of po.lines) {
        let qtyToReceive = line.quantityOrdered - line.quantityReceived;
        if (qtyToReceive <= 0) qtyToReceive = line.quantityOrdered;

        if (items && items.length > 0) {
          const match = items.find(
            (i) =>
              i.purchaseOrderLineId === line.id ||
              i.lineId === line.id ||
              i.productId === line.productId,
          );
          if (match) {
            const explicitQty = match.quantityReceived ?? match.quantity;
            if (explicitQty !== undefined) {
              qtyToReceive = Number(explicitQty);
            }
          }
        }

        if (qtyToReceive <= 0) continue;

        await tx.purchaseOrderLine.update({
          where: { id: line.id },
          data: { quantityReceived: { increment: qtyToReceive } },
        });

        if (targetWarehouseId) {
          const invItem = await tx.inventoryItem.upsert({
            where: {
              productId_warehouseId: {
                productId: line.productId,
                warehouseId: targetWarehouseId,
              },
            },
            update: { quantityOnHand: { increment: qtyToReceive } },
            create: {
              tenantId: targetTenantId,
              productId: line.productId,
              warehouseId: targetWarehouseId,
              quantityOnHand: qtyToReceive,
            },
          });

          await tx.inventoryMovement.create({
            data: {
              tenantId: targetTenantId,
              inventoryItemId: invItem.id,
              quantityChange: qtyToReceive,
              reason: MovementReason.PURCHASE_RECEIPT,
              referenceId: po.id,
            },
          });
        }
      }

      const updated = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: PurchaseOrderStatus.RECEIVED,
          ...(targetWarehouseId ? { warehouseId: targetWarehouseId } : {}),
        },
        include: { lines: true },
      });

      return this.formatPo(updated);
    });
  }
}
