export type PurchaseOrderLineFields = {
    purchaseOrderId: number;
    articleNumber: string;
    quantity: number;
};

export type PurchaseOrderLine = PurchaseOrderLineFields & {
    id: number;
};

export type PurchaseOrderLineResponse = {
    purchaseOrderId: number;
    articleNumber: string;
    quantity: number;
    id: number;
};

export type PurchaseOrderLineRepository = {
    findById(id: number): Promise<PurchaseOrderLine | undefined>;
    exists(id: number): Promise<boolean>;
    insert(fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine>;
    update(id: number, fields: PurchaseOrderLineFields): Promise<PurchaseOrderLine>;
    deleteById(id: number): Promise<void>;
    countByPurchaseOrderId(purchaseOrderId: number): Promise<number>;
};
