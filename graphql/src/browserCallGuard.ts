export function allowedOrigins(port: number): ReadonlySet<string> {
    const configured = process.env.ALLOWED_ORIGINS ?? `http://localhost:${port}`;
    return new Set(configured.split(',').map((origin) => origin.trim()).filter(Boolean));
}

export function rejectedHeader(
    origin: string | undefined,
    fetchSite: string | undefined,
    allowed: ReadonlySet<string>,
): 'origin' | 'sec-fetch-site' | undefined {
    if (origin !== undefined) return allowed.has(origin) ? undefined : 'origin';
    if (fetchSite === undefined || fetchSite === 'same-origin' || fetchSite === 'none') return undefined;
    return 'sec-fetch-site';
}
