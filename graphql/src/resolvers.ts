import { GraphQLError } from 'graphql';

import type { Database } from '../database/connection.js';
import type { Artist, Festival, Performance, ScheduleEntry, Stage } from '../database/generated/prisma/client.js';
import { login, requireSession, type Session } from './auth.js';
import { badInput, parseId, text } from './validation.js';

export type Context = { db: Database; session: Session | null };

function notFound(type: string, id: number): GraphQLError {
    return new GraphQLError(`${type} ${id} does not exist`, { extensions: { code: 'NOT_FOUND' } });
}

const byStart = { startsAt: 'asc' } as const;
const isoDate = (date: Date) => date.toISOString().slice(0, 10);

export const resolvers = {
    Query: {
        festivals: (_: unknown, __: unknown, { db }: Context) => db.festival.findMany({ orderBy: { startDate: 'asc' } }),

        festival: async (_: unknown, args: { id: string }, { db }: Context) => {
            const id = parseId('id', args.id);
            const festival = await db.festival.findUnique({ where: { id } });
            if (!festival) throw notFound('Festival', id);
            return festival;
        },

        artist: async (_: unknown, args: { id: string }, { db }: Context) => {
            const id = parseId('id', args.id);
            const artist = await db.artist.findUnique({ where: { id } });
            if (!artist) throw notFound('Artist', id);
            return artist;
        },

        mySchedule: (_: unknown, __: unknown, { db, session }: Context) => {
            const { userId } = requireSession(session);
            return db.scheduleEntry.findMany({ where: { userId }, orderBy: { performance: byStart } });
        },
    },

    Mutation: {
        login: async (_: unknown, args: { username: string; password: string }, { db }: Context) => {
            const username = text('username', args.username, 50);
            if (args.password.length === 0 || args.password.length > 200) {
                throw badInput('password', 'must be 1 to 200 characters');
            }
            const token = await login(db, username, args.password);
            if (!token) {
                throw new GraphQLError('Wrong username or password', { extensions: { code: 'UNAUTHENTICATED' } });
            }
            return token;
        },

        logout: async (_: unknown, __: unknown, { db, session }: Context) => {
            const { tokenHash } = requireSession(session);
            await db.session.delete({ where: { tokenHash } });
            return true;
        },

        addToMySchedule: async (_: unknown, args: { performanceId: string; note?: string | null }, { db, session }: Context) => {
            const { userId } = requireSession(session);
            const performanceId = parseId('performanceId', args.performanceId);
            const note = args.note == null ? null : text('note', args.note, 200);

            const performance = await db.performance.findUnique({ where: { id: performanceId } });
            if (!performance) throw notFound('Performance', performanceId);

            // Two performances overlap when each starts before the other ends.
            // This also catches adding the same performance twice.
            const clash = await db.scheduleEntry.findFirst({
                where: {
                    userId,
                    performance: { startsAt: { lt: performance.endsAt }, endsAt: { gt: performance.startsAt } },
                },
            });
            if (clash) {
                throw new GraphQLError(`Performance ${performanceId} overlaps performance ${clash.performanceId} in your schedule`, {
                    extensions: { code: 'SCHEDULE_CONFLICT', conflictingPerformanceId: String(clash.performanceId) },
                });
            }
            return db.scheduleEntry.create({ data: { userId, performanceId, note } });
        },

        removeFromMySchedule: async (_: unknown, args: { performanceId: string }, { db, session }: Context) => {
            const { userId } = requireSession(session);
            const performanceId = parseId('performanceId', args.performanceId);
            const { count } = await db.scheduleEntry.deleteMany({ where: { userId, performanceId } });
            if (count === 0) {
                throw new GraphQLError(`Performance ${performanceId} is not in your schedule`, { extensions: { code: 'NOT_FOUND' } });
            }
            return true;
        },
    },

    Festival: {
        startDate: (festival: Festival) => isoDate(festival.startDate),
        endDate: (festival: Festival) => isoDate(festival.endDate),
        stages: (festival: Festival, _: unknown, { db }: Context) =>
            db.stage.findMany({ where: { festivalId: festival.id }, orderBy: { id: 'asc' } }),
    },

    Stage: {
        festival: (stage: Stage, _: unknown, { db }: Context) => db.festival.findUniqueOrThrow({ where: { id: stage.festivalId } }),
        performances: (stage: Stage, _: unknown, { db }: Context) =>
            db.performance.findMany({ where: { stageId: stage.id }, orderBy: byStart }),
    },

    Artist: {
        performances: (artist: Artist, _: unknown, { db }: Context) =>
            db.performance.findMany({ where: { artistId: artist.id }, orderBy: byStart }),
    },

    Performance: {
        startsAt: (performance: Performance) => performance.startsAt.toISOString(),
        endsAt: (performance: Performance) => performance.endsAt.toISOString(),
        stage: (performance: Performance, _: unknown, { db }: Context) =>
            db.stage.findUniqueOrThrow({ where: { id: performance.stageId } }),
        artist: (performance: Performance, _: unknown, { db }: Context) =>
            db.artist.findUniqueOrThrow({ where: { id: performance.artistId } }),
    },

    ScheduleEntry: {
        performance: (entry: ScheduleEntry, _: unknown, { db }: Context) =>
            db.performance.findUniqueOrThrow({ where: { id: entry.performanceId } }),
        addedAt: (entry: ScheduleEntry) => entry.addedAt.toISOString(),
    },
};
