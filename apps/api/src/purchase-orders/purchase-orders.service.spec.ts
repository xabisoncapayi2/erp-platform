import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PurchaseOrderStatus } from '@prisma/client';
import { PurchaseOrdersService } from './purchase-orders.service';

describe('PurchaseOrdersService', () => {
  let service: PurchaseOrdersService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      purchaseOrder: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      purchaseOrderLine: {
        update: jest.fn(),
      },
      inventoryItem: {
        upsert: jest.fn(),
      },
      inventoryMovement: {
        create: jest.fn(),
      },
      warehouse: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    service = new PurchaseOrdersService(prisma);
  });

  describe('cancelOrder', () => {
    it('cancels a draft or submitted purchase order for the tenant', async () => {
      prisma.purchaseOrder.findFirst.mockResolvedValue({
        id: 'po-1',
        tenantId: 'tenant-1',
        status: PurchaseOrderStatus.SUBMITTED,
      });
      prisma.purchaseOrder.update.mockResolvedValue({
        id: 'po-1',
        tenantId: 'tenant-1',
        status: PurchaseOrderStatus.CANCELLED,
        lines: [],
      });

      const result = await service.cancelOrder('po-1', 'tenant-1');
      expect(result?.status).toBe(PurchaseOrderStatus.CANCELLED);
    });

    it('blocks cancelling a purchase order that has already been received', async () => {
      prisma.purchaseOrder.findFirst.mockResolvedValue({
        id: 'po-1',
        tenantId: 'tenant-1',
        status: PurchaseOrderStatus.RECEIVED,
      });

      await expect(service.cancelOrder('po-1', 'tenant-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws NotFoundException if the purchase order belongs to another tenant', async () => {
      prisma.purchaseOrder.findFirst.mockResolvedValue(null);

      await expect(service.cancelOrder('po-1', 'tenant-2')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('receiveOrder', () => {
    it('atomically updates PO lines, increments inventory, and logs movement inside $transaction', async () => {
      prisma.purchaseOrder.findFirst.mockResolvedValue({
        id: 'po-1',
        tenantId: 'tenant-1',
        warehouseId: 'wh-1',
        status: PurchaseOrderStatus.SUBMITTED,
        lines: [
          {
            id: 'line-1',
            productId: 'prod-1',
            quantityOrdered: 10,
            quantityReceived: 0,
            unitCost: 50,
          },
        ],
      });
      prisma.inventoryItem.upsert.mockResolvedValue({ id: 'inv-1' });
      prisma.purchaseOrder.update.mockResolvedValue({
        id: 'po-1',
        tenantId: 'tenant-1',
        warehouseId: 'wh-1',
        status: PurchaseOrderStatus.RECEIVED,
        lines: [
          {
            id: 'line-1',
            productId: 'prod-1',
            quantityOrdered: 10,
            quantityReceived: 10,
            unitCost: 50,
          },
        ],
      });

      const result = await service.receiveOrder('po-1', 'tenant-1');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.inventoryItem.upsert).toHaveBeenCalledTimes(1);
      expect(prisma.inventoryMovement.create).toHaveBeenCalledTimes(1);
      expect(result?.status).toBe(PurchaseOrderStatus.RECEIVED);
    });
  });
});
