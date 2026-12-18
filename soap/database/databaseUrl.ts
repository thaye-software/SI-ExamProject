export function databaseUrl(): string {
    return (
        process.env.DATABASE_URL ??
        `postgresql://guldbergteknik:guldbergteknik@127.0.0.1:${process.env.POSTGRES_PORT ?? 5434}/guldbergteknik?schema=public`
    );
}
