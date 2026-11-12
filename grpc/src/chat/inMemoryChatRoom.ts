import type { ChatListener, ChatMessage } from './chatTypes.js';
import type { ChatRoom } from './interface/chatRoom.js';

export class InMemoryChatRoom implements ChatRoom {
    private readonly listeners = new Map<number, Set<ChatListener>>();

    publish(message: ChatMessage): void {
        for (const listener of this.listeners.get(message.orderId) ?? []) {
            listener(message);
        }
    }

    subscribe(orderId: number, listener: ChatListener): () => void {
        const listeners = this.listeners.get(orderId) ?? new Set<ChatListener>();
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
