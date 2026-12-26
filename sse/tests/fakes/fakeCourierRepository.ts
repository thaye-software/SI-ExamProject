import type { Courier } from '../../src/courier/courierTypes.js';
import type { CourierRepository } from '../../src/courier/interface/courierRepository.js';
import type { FakeOrderRepository } from './fakeOrderRepository.js';

export const seedCouriers: Courier[] = [
    { id: 1, name: 'Sofie Hansen' },
    { id: 2, name: 'Mads Larsen' },
];

export class FakeCourierRepository implements CourierRepository {
    constructor(
        private readonly couriers: Courier[] = seedCouriers.map((courier) => ({ ...courier })),
        private readonly orders?: FakeOrderRepository,
    ) {}

    async findWithFewestOrders(): Promise<Courier | undefined> {
        if (this.couriers.length === 0) {
            return undefined;
        }

        const ranked = this.couriers
            .map((courier) => ({
                ...courier,
                orders: this.orders?.countByCourier(courier.id) ?? 0,
            }))
            .sort((left, right) => left.orders - right.orders || left.id - right.id);

        const chosen = ranked[0];
        return chosen ? { id: chosen.id, name: chosen.name } : undefined;
    }
}
