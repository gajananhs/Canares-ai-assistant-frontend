/** Shapes mirrored from the CanaresAI backend (src/modules/*). */

export type Role = 'user' | 'admin' | 'super_admin';
export type UserStatus = 'active' | 'suspended' | 'deleted';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  emailVerified: boolean;
  timezone: string;
  locale: string;
  createdAt?: string;
}

export interface AuthSession {
  user: User;
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  /** Present only when the backend runs outside production. */
  verificationHint?: { otpCode: string };
}

export interface HealthStatus {
  status: string;
  service: string;
  runtime: string;
  timestamp: string;
  dependencies: {
    mongodb: string;
    redis: string;
    geminiConfigured: boolean;
    s3Configured: boolean;
    emailConfigured: boolean;
  };
}

export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly';
export type ReminderStatus = 'scheduled' | 'completed' | 'cancelled';

export interface Reminder {
  id?: string;
  _id?: string;
  title: string;
  rawNaturalText?: string | null;
  scheduledAtUtc: string;
  timezone: string;
  recurrenceRule: RecurrenceRule;
  status: ReminderStatus;
  createdAt?: string;
}

export interface ParsedReminder {
  title: string;
  scheduledAtUtc: string;
  timezone?: string;
  recurrenceRule?: RecurrenceRule;
  confidence?: number;
}

export interface Call {
  id?: string;
  _id?: string;
  callerNumber: string;
  receiverNumber: string;
  direction?: string;
  status?: string;
  durationSeconds?: number;
  summary?: string | null;
  createdAt?: string;
}

export interface Contact {
  id?: string;
  _id?: string;
  name: string;
  phoneNumber: string;
  notes?: string;
  vipRouting: 'ai_handle' | 'forward' | 'block';
}

export interface DocumentItem {
  id?: string;
  _id?: string;
  originalName?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  status?: string;
  createdAt?: string;
}

export interface CalendarEventConflict {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
}

export interface CalendarEvent {
  id?: string;
  _id?: string;
  title: string;
  description?: string;
  startAt: string;
  endAt: string;
  timezone?: string;
  /** 'google' for synced events, 'internal' for ones created in the app. */
  source?: 'internal' | 'google';
  externalEventId?: string | null;
  /** Raw iCal RRULE from Google, expanded client-side. */
  recurrenceRule?: string | null;
  /** ISO dates the series skips. */
  exceptions?: string[];
  status?: 'confirmed' | 'cancelled';
  conflicts?: CalendarEventConflict[];
}

export interface CalendarConnection {
  id?: string;
  _id?: string;
  provider: 'google';
  accountEmail?: string | null;
  status: 'active' | 'revoked' | 'expired';
  lastSyncedAt?: string | null;
}

export interface CalendarConnectionsResponse {
  /** False when the backend has no GOOGLE_OAUTH_* credentials set. */
  googleOAuthConfigured: boolean;
  connections: CalendarConnection[];
}

export interface NotificationItem {
  id?: string;
  _id?: string;
  title?: string;
  body?: string;
  type?: string;
  readAt?: string | null;
  createdAt?: string;
}

export type AssistAction =
  | 'none'
  | 'check_calendar_availability'
  | 'take_message'
  | 'create_reminder'
  | 'answer_faq'
  | string;

export interface AssistPolicy {
  status: 'none' | 'executed' | 'blocked' | 'awaiting_confirmation' | string;
  reason: string;
  actionResult?: Record<string, unknown>;
}

/** Reply from the Gemini-backed assistant endpoint. */
export interface AssistReply {
  intent: string;
  confidence: number;
  entities?: Record<string, unknown>;
  proposedAction: AssistAction;
  policy: AssistPolicy;
  responseText: string;
}

export interface Subscription {
  planId: string;
  status: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
}

/** Any entity the backend returns may carry `_id` instead of `id`. */
export function entityId(entity: { id?: string; _id?: string }): string {
  return entity.id ?? entity._id ?? '';
}
