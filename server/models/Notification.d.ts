import type { HydratedDocument, Model } from 'mongoose';

export interface NotificationRecord {
  userId: string;
  type: string;
  title?: string;
  message?: string;
  data?: Record<string, unknown>;
  isRead?: boolean;
  readAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
  markAsRead?(): Promise<HydratedDocument<NotificationRecord>>;
}

export interface NotificationStatics {
  markAllReadForUser(userId: string): Promise<unknown>;
  getUnreadCount(userId: string): Promise<number>;
  createForUser(userId: string, data: Record<string, unknown>): Promise<HydratedDocument<NotificationRecord>>;
  createForUsers(userIds: string[], data: Record<string, unknown>): Promise<Array<HydratedDocument<NotificationRecord>>>;
}

declare const Notification: Model<NotificationRecord> & NotificationStatics;
export default Notification;
