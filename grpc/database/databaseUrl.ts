export function databaseUrl(): string {
    return (
        process.env.DATABASE_URL ??
        `postgresql://fooddelivery:fooddelivery@localhost:${process.env.POSTGRES_PORT ?? 5432}/fooddelivery?schema=public`
    );
}
