import 'dotenv/config';

import { connectShards } from '../database/shards.js';
import { connectWarehouse } from './connection.js';
import { extractShard } from './extract.js';
import { load } from './load.js';
import { transform } from './transform.js';

const shards = connectShards();
const warehouse = connectWarehouse();

async function main(): Promise<void> {
    const snapshots = await Promise.all(shards.all.map(extractShard));
    await load(warehouse, snapshots.map(transform));

    // Run it twice: the warehouse counts stay the same. Customers, orders and
    // chat messages add up to the shard counts; couriers count once, not once per shard.
    console.log('Extracted from the shards');
    console.table(
        snapshots.map((snapshot) => ({
            shard: snapshot.shard,
            customers: snapshot.customers.length,
            couriers: snapshot.couriers.length,
            orders: snapshot.orders.length,
            chatMessages: snapshot.chatMessages.length,
        })),
    );
    console.log('Now in the warehouse');
    console.table({
        customers: await warehouse.customer.count(),
        couriers: await warehouse.courier.count(),
        orders: await warehouse.order.count(),
        chatMessages: await warehouse.chatMessage.count(),
    });
}

main()
    .catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => Promise.all([shards.disconnect(), warehouse.$disconnect()]));
