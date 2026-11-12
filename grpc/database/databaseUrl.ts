export function databaseUrl(): string {
    return (
        process.env.DATABASE_URL ??
        `postgresql://fooddelivery:fooddelivery@127.0.0.1:${process.env.POSTGRES_PORT ?? 5432}/fooddelivery?schema=public`
    );
}
