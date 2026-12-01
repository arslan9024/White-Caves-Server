export interface PushNotificationPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  data?: Record<string, any>;
  actions?: Array<{
    action: string;
    title: string;
    icon?: string;
  }>;
}

export interface NotificationPreferences {
  userId: string;
  pushEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  doNotDisturb: {
    enabled: boolean;
    startTime: string; // HH:mm format
    endTime: string;
  };
  notificationTypes: {
    messageReceived: boolean;
    conversationInvite: boolean;
    systemAlert: boolean;
    analytics: boolean;
  };
}

export interface NotificationLog {
  id: string;
  userId: string;
  type: string;
  payload: PushNotificationPayload;
  sentAt: Date;
  status: 'pending' | 'sent' | 'failed' | 'read';
  error?: string;
}
