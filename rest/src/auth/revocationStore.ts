import { createClient } from 'redis';

export interface RevocationStore {
    isRevoked(jwtId: string): Promise<boolean>;
    revoke(jwtId: string, secondsUntilExpiry: number): Promise<void>;
    close(): Promise<void>;
}

export class RedisRevocationStore implements RevocationStore {
    private constructor(private readonly client: ReturnType<typeof createClient>) {}

    static async connect(url: string): Promise<RedisRevocationStore> {
        const client = createClient({ url });
        client.on('error', (error) => console.error('Redis error', error));
        await client.connect();
        return new RedisRevocationStore(client);
    }

    async isRevoked(jwtId: string): Promise<boolean> {
        return (await this.client.exists(`revoked:${jwtId}`)) === 1;
    }

    async revoke(jwtId: string, secondsUntilExpiry: number): Promise<void> {
        // Redis keeps short-lived token revocations separate from the
        // relational database that stores football-league data.
        await this.client.set(`revoked:${jwtId}`, '1', { EX: Math.max(1, secondsUntilExpiry) });
    }

    async close(): Promise<void> {
        if (this.client.isOpen) await this.client.quit();
    }
}

export class InMemoryRevocationStore implements RevocationStore {
    private readonly revoked = new Map<string, number>();

    async isRevoked(jwtId: string): Promise<boolean> {
        const expiresAt = this.revoked.get(jwtId);
        if (!expiresAt) return false;
        if (expiresAt <= Date.now()) {
            this.revoked.delete(jwtId);
            return false;
        }
        return true;
    }

    async revoke(jwtId: string, secondsUntilExpiry: number): Promise<void> {
        this.revoked.set(jwtId, Date.now() + secondsUntilExpiry * 1000);
    }

    async close(): Promise<void> {}
}

