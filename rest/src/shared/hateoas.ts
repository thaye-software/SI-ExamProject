import type { Pagination } from './validation.js';

export type Link = { href: string; method?: string };

export function link(href: string, method?: string): Link {
    return { href, ...(method ? { method } : {}) };
}

function pageHref(path: string, pagination: Pagination, page: number, filters: Record<string, string>): string {
    const params = new URLSearchParams({ page: String(page), size: String(pagination.size) });
    if (pagination.q) params.set('q', pagination.q);
    for (const [name, value] of Object.entries(filters)) params.set(name, value);
    return `${path}?${params.toString()}`;
}

export function pagedCollection<T>(
    embeddedName: string,
    path: string,
    pagination: Pagination,
    totalItems: number,
    items: T[],
    filters: Record<string, string> = {},
): Record<string, unknown> {
    const totalPages = Math.ceil(totalItems / pagination.size);
    const lastPage = Math.max(totalPages, 1);
    const links: Record<string, Link> = {
        self: link(pageHref(path, pagination, pagination.page, filters)),
        first: link(pageHref(path, pagination, 1, filters)),
        last: link(pageHref(path, pagination, lastPage, filters)),
    };
    if (pagination.page > 1) links.prev = link(pageHref(path, pagination, pagination.page - 1, filters));
    if (pagination.page < totalPages) links.next = link(pageHref(path, pagination, pagination.page + 1, filters));

    return {
        _links: links,
        page: { number: pagination.page, size: pagination.size, totalItems, totalPages },
        _embedded: { [embeddedName]: items },
    };
}

