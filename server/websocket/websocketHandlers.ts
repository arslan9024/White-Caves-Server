import { Socket } from 'socket.io';
import { createLogger } from '../utils/logger.js';

const logger = createLogger('WebSocketHandlers');

export function handleConversationJoinHelper(svc: any, socket: Socket, conversationId: string): void {
    socket.join(`conversation:${conversationId}`);

    if (!svc.conversationRooms.has(conversationId)) {
      svc.conversationRooms.set(conversationId, new Set());
    }
    svc.conversationRooms.get(conversationId)!.add(socket.id);

    logger.debug(`User joined conversation: ${conversationId}`);

    // Notify others in conversation
    socket.to(`conversation:${conversationId}`).emit('user-joined', {
      userId: socket.data.userId,
      conversationId,
      timestamp: new Date(),
    });
  }

  /**
   * Handle conversation leave
   */
export function handleConversationLeaveHelper(svc: any, socket: Socket, conversationId: string): void {
    socket.leave(`conversation:${conversationId}`);

    const room = svc.conversationRooms.get(conversationId);
    if (room) {
      room.delete(socket.id);
      if (room.size === 0) {
        svc.conversationRooms.delete(conversationId);
      }
    }

    logger.debug(`User left conversation: ${conversationId}`);

    // Notify others in conversation
    socket.to(`conversation:${conversationId}`).emit('user-left', {
      userId: socket.data.userId,
      conversationId,
      timestamp: new Date(),
    });
  }

  /**
   * Handle new message
   */
export function handleNewMessageHelper(svc: any, socket: Socket, data: Record<string, any>): void {
    const { conversationId, content, contentType } = data;

    logger.info(`New message in conversation ${conversationId}`);

    // Broadcast to all in conversation
    svc.io.to(`conversation:${conversationId}`).emit('message-received', {
      id: data.id || `msg-${Date.now()}`,
      conversationId,
      userId: socket.data.userId,
      content,
      contentType,
      timestamp: new Date(),
      status: 'sent',
    });

    // Update last activity
    const user = svc.connectedUsers.get(socket.id);
    if (user) {
      user.lastActivity = new Date();
    }
  }

  /**
   * Handle message update
   */
export function handleMessageUpdateHelper(svc: any, socket: Socket, data: Record<string, any>): void {
    const { conversationId, messageId, content } = data;

    logger.info(`Message ${messageId} updated`);

    svc.io.to(`conversation:${conversationId}`).emit('message-updated', {
      messageId,
      conversationId,
      content,
      updatedAt: new Date(),
      updatedBy: socket.data.userId,
    });
  }

  /**
   * Handle message deletion
   */
export function handleMessageDeleteHelper(svc: any, socket: Socket, data: Record<string, any>): void {
    const { conversationId, messageId } = data;

    logger.info(`Message ${messageId} deleted`);

    svc.io.to(`conversation:${conversationId}`).emit('message-deleted', {
      messageId,
      conversationId,
      deletedAt: new Date(),
      deletedBy: socket.data.userId,
    });
  }

  /**
   * Handle message read receipt
   */
export function handleMessageReadHelper(svc: any, socket: Socket, data: Record<string, any>): void {
    const { conversationId, messageId } = data;

    svc.io.to(`conversation:${conversationId}`).emit('message-read', {
      messageId,
      conversationId,
      readBy: socket.data.userId,
      readAt: new Date(),
    });
  }

  /**
   * Handle typing start
   */
export function handleTypingStartHelper(svc: any, socket: Socket, data: Record<string, any>): void {
    const { conversationId } = data;
    const userId = socket.data.userId;

    const key = `${conversationId}:${userId}`;
    svc.typingUsers.set(key, {
      userId,
      conversationId,
      startedAt: new Date(),
    });

    socket.to(`conversation:${conversationId}`).emit('user-typing', {
      userId,
      conversationId,
    });
  }

  /**
   * Handle typing stop
   */
export function handleTypingStopHelper(svc: any, socket: Socket, data: Record<string, any>): void {
    const { conversationId } = data;
    const userId = socket.data.userId;

    const key = `${conversationId}:${userId}`;
    svc.typingUsers.delete(key);

    socket.to(`conversation:${conversationId}`).emit('user-stopped-typing', {
      userId,
      conversationId,
    });
  }

  /**
   * Handle presence update
   */
export function handlePresenceUpdateHelper(svc: any, socket: Socket, data: Record<string, any>): void {
    const userId = socket.data.userId;
    const { status, lastSeen } = data;

    // Broadcast presence to all connected users of this user
    svc.io.to(`user:${userId}`).emit('presence-update', {
      userId,
      status,
      lastSeen: lastSeen || new Date(),
    });

    // Update local user record
    const user = svc.connectedUsers.get(socket.id);
    if (user) {
      user.lastActivity = new Date();
    }
  }

  /**
   * Handle disconnect
   */
