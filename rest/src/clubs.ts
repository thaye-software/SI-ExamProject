import type { FastifyReply, FastifyRequest } from 'fastify';

import { db } from '../database/connection.js';
import type { Club, Prisma } from '../database/generated/prisma/client.js';
import { readPage, readPathId } from './input.js';
import { notFound, pagedCollection } from './replies.js';

// GET /clubs?q=&page=&size=
export async function listClubs(request: FastifyRequest, reply: FastifyReply) {
    const { page, size, q } = readPage(request);

    // Without q the search text is empty, and every name contains an empty text.
    const search = { contains: q, mode: 'insensitive' } as const;
    const where: Prisma.ClubWhereInput = { OR: [{ name: search }, { city: search }, { homeGround: search }] };
    const [total, clubs] = await db.$transaction([
        db.club.count({ where }),
        db.club.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * size, take: size }),
    ]);

    reply.header('Cache-Control', 'public, max-age=60');
    return pagedCollection('/api/v1/clubs', { page, size, q }, total, { clubs: clubs.map(toJson) });
}

// GET /clubs/{id}
export async function getClub(request: FastifyRequest, reply: FastifyReply) {
    const id = readPathId(request);
    const club = await db.club.findUnique({ where: { id } });
    if (!club) throw notFound(`Club ${id}`);

    reply.header('Cache-Control', 'public, max-age=60');
    return toJson(club);
}

function toJson(club: Club) {
    return {
        id: club.id,
        name: club.name,
        city: club.city,
        homeGround: club.homeGround,
        _links: {
            self: { href: `/api/v1/clubs/${club.id}` },
            fixtures: { href: `/api/v1/fixtures?page=1&size=10&clubId=${club.id}` },
        },
    };
}
