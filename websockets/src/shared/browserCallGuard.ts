import type { IncomingHttpHeaders } from 'node:http';

// CSRF protection. This API is called by tools such as Postman, never by a web
// page. Browsers add `Origin` to every cross-origin handshake and
// `Sec-Fetch-Site` to every request, and page scripts cannot remove either, so
// a call carrying them was made by a web page and is refused before the upgrade.
const BROWSER_HEADERS = ['origin', 'sec-fetch-site'] as const;

export function browserCallHeader(headers: IncomingHttpHeaders): string | undefined {
    return BROWSER_HEADERS.find((header) => headerPresent(headers[header]));
}

function headerPresent(value: string | string[] | number | undefined): boolean {
    if (typeof value === 'string') {
        return value.length > 0;
    }
    if (Array.isArray(value)) {
        return value.length > 0;
    }
    return false;
}

export function browserCallRejectedBody(header: string): {
    code: 'BROWSER_CALL_REJECTED';
    message: string;
    header: string;
} {
    return {
        code: 'BROWSER_CALL_REJECTED',
        message: 'Calls from web pages are not accepted',
        header,
    };
}
