import type { FastifyInstance } from 'fastify';
import type { Prisma } from '../../database/generated/prisma/client.js';
import type { Database } from '../../database/connection.js';
import { clubRepresentation } from '../representations.js';
import { notFound } from '../shared/errors.js';
import { pagedCollection } from '../shared/hateoas.js';
import { pagination, parseId } from '../shared/validation.js';

const PATH = '/api/v1/clubs';

export function registerClubRoutes(app: FastifyInstance, db: Database): void {
    app.get(PATH, async (request, reply) => {
        const page = pagination(request.query);
        const where: Prisma.ClubWhereInput = page.q
            ? {
                  OR: [
                      { name: { contains: page.q, mode: 'insensitive' } },
                      { city: { contains: page.q, mode: 'insensitive' } },
                      { homeGround: { contains: page.q, mode: 'insensitive' } },
                  ],
              }
            : {};
        const [total, clubs] = await db.$transaction([
            db.club.count({ where }),
            db.club.findMany({
                where,
                orderBy: [{ name: 'asc' }, { id: 'asc' }],
                skip: (page.page - 1) * page.size,
                take: page.size,
            }),
        ]);
        reply.header('Cache-Control', 'public, max-age=60');
        return pagedCollection('clubs', PATH, page, total, clubs.map(clubRepresentation));
    });

    app.get<{ Params: { id: string } }>(`${PATH}/:id`, async (request, reply) => {
        const id = parseId('id', request.params.id);
        const club = await db.club.findUnique({ where: { id } });
        if (!club) throw notFound('Club', id);
        reply.header('Cache-Control', 'public, max-age=60');
        return clubRepresentation(club);
    });
}

