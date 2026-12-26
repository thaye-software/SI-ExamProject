export function databaseUrl(): string {
    return (
        process.env.DATABASE_URL ??
        `postgresql://fooddelivery:fooddelivery@127.0.0.1:${process.env.POSTGRES_PORT ?? 5435}/fooddelivery?schema=public`
    );
}
