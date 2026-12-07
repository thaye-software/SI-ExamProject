export function databaseUrl(): string {
    return (
        process.env.DATABASE_URL ??
        `postgresql://festival:festival@127.0.0.1:${process.env.POSTGRES_PORT ?? 5433}/festival?schema=public`
    );
}
