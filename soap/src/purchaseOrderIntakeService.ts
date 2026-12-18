import { createPurchaseOrderService } from './purchaseOrder/purchaseOrderService.js';
import type { PurchaseOrderRepository } from './purchaseOrder/purchaseOrderTypes.js';
import { createPurchaseOrderLineService } from './purchaseOrderLine/purchaseOrderLineService.js';
import type { PurchaseOrderLineRepository } from './purchaseOrderLine/purchaseOrderLineTypes.js';

export function createPurchaseOrderIntakeService({
    orders,
    lines,
}: {
    orders: PurchaseOrderRepository;
    lines: PurchaseOrderLineRepository;
}) {
    const purchaseOrderService = createPurchaseOrderService({ orders, lines });
    const purchaseOrderLineService = createPurchaseOrderLineService({ lines, orders });

    return {
        PurchaseOrderService: {
            PurchaseOrderPort: {
                ...purchaseOrderService,
                ...purchaseOrderLineService,
            },
        },
    };
}
