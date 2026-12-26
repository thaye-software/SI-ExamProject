import type { Courier } from '../courierTypes.js';

export interface CourierRepository {
    findWithFewestOrders(): Promise<Courier | undefined>;
}
