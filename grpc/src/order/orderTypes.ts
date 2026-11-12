export type PlaceOrderInput = {
    customerId: number;
    items: string[];
    deliveryAddress: string;
};

export type NewOrder = PlaceOrderInput & {
    courierId: number;
};

export type Order = NewOrder & {
    id: number;
    createdAt: Date;
};
