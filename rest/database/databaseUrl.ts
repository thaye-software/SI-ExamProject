export function databaseUrl(): string {
    return (
        process.env.DATABASE_URL ??
        `postgresql://football:League-Pg-2027@127.0.0.1:${process.env.POSTGRES_PORT ?? 5437}/football?schema=public`
    );
}

