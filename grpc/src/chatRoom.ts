import type { ChatMessage } from '../database/generated/prisma/client.js';

type Listener = (message: ChatMessage) => void;

/**
 * Connects the open Chat streams of one order. Each stream subscribes to its
 * order; a published message goes to every stream subscribed to that order,
 * the sender's included. Lives in memory, so it only connects streams on
 * this server process.
 */
export class ChatRoom {
    private readonly listeners = new Map<number, Set<Listener>>();

    publish(message: ChatMessage): void {
        for (const listener of this.listeners.get(message.orderId) ?? []) {
            listener(message);
        }
    }

    /** Returns the function that unsubscribes again. */
    subscribe(orderId: number, listener: Listener): () => void {
        const listeners = this.listeners.get(orderId) ?? new Set<Listener>();
        listeners.add(listener);
        this.listeners.set(orderId, listeners);

        return () => {
            listeners.delete(listener);
            if (listeners.size === 0) {
                this.listeners.delete(orderId);
            }
        };
    }
}
