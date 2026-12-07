import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import { GraphQLError } from 'graphql';

import type { Database } from '../database/connection.js';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keyLength: number) => Promise<Buffer>;

const SESSION_TTL_MS = 60 * 60 * 1000;
const KEY_LENGTH = 64;

/** Stored as `salt:hash`, both hex. */
export async function hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const hash = await scryptAsync(password, salt, KEY_LENGTH);
    return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
    const [saltHex, hashHex] = stored.split(':');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), KEY_LENGTH);
    return timingSafeEqual(actual, expected);
}

// Compared against when the username does not exist, so a wrong username
// takes as long as a wrong password and does not reveal which users exist.
const DUMMY_HASH = await hashPassword('not-a-real-password');

/** The token is only ever stored as this hash. */
export function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

/** Returns a new bearer token, or null if the username or password is wrong. */
export async function login(db: Database, username: string, password: string): Promise<string | null> {
    const user = await db.user.findUnique({ where: { username } });
    const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) return null;

    const token = randomBytes(32).toString('base64url');
    await db.session.create({
        data: { tokenHash: hashToken(token), userId: user.id, expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
    });
    return token;
}

export type Session = { userId: number; tokenHash: string };

/** Resolves the `Authorization: Bearer <token>` header to a live session, or null. */
export async function sessionFromHeader(db: Database, header: string | null): Promise<Session | null> {
    const match = header?.match(/^Bearer ([A-Za-z0-9_-]{1,100})$/);
    if (!match) return null;
    const tokenHash = hashToken(match[1]);
    const session = await db.session.findUnique({ where: { tokenHash } });
    if (!session || session.expiresAt <= new Date()) return null;
    return { userId: session.userId, tokenHash };
}

export function requireSession(session: Session | null): Session {
    if (!session) {
        throw new GraphQLError('A valid bearer token is required', { extensions: { code: 'UNAUTHENTICATED' } });
    }
    return session;
}
