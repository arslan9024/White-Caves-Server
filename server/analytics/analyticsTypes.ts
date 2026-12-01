export interface EventData {
  userId: string;
  eventType: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface UserAnalytics {
  userId: string;
  totalMessages: number;
  totalConversations: number;
  avgResponseTime: number;
  activeHours: number[];
  deviceTypes: Map<string, number>;
  messageFrequency: { hour: number; count: number }[];
}

export interface ConversationAnalytics {
  conversationId: string;
  participantCount: number;
  duration: number;
  messageCount: number;
  mediaCount: number;
  sentiment?: 'positive' | 'neutral' | 'negative';
  resolution?: boolean;
  tags?: string[];
}

export interface DashboardMetrics {
  totalUsers: number;
  activeUsers24h: number;
  totalConversations: number;
  totalMessages: number;
  avgResponseTime: number;
  messagePerHour: number;
  topUsers: Array<{ userId: string; messageCount: number }>;
  topConversations: Array<{ conversationId: string; messageCount: number }>;
}
