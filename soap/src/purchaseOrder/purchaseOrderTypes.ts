export type PurchaseOrderFields = {
    buyerOrderNumber: string;
    shipToSite: string;
    deliveryNote: string | null;
};

export type PurchaseOrder = PurchaseOrderFields & {
    id: number;
};

export type PurchaseOrderResponse = {
    buyerOrderNumber: string;
    shipToSite: string;
    deliveryNote?: string;
    id: number;
};

export type PurchaseOrderRepository = {
    findById(id: number): Promise<PurchaseOrder | undefined>;
    findAll(): Promise<PurchaseOrder[]>;
    exists(id: number): Promise<boolean>;
    buyerOrderNumberTaken(buyerOrderNumber: string, exceptId?: number): Promise<boolean>;
    insert(fields: PurchaseOrderFields): Promise<PurchaseOrder>;
    update(id: number, fields: PurchaseOrderFields): Promise<PurchaseOrder>;
    deleteById(id: number): Promise<void>;
    countLines(id: number): Promise<number>;
};
