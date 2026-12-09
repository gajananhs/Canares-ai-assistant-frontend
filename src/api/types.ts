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
  name?: string;
  fileName?: string;
  mimeType?: string;
  /** The API returns fileSizeBytes; sizeBytes is accepted for older payloads. */
  fileSizeBytes?: number;
  sizeBytes?: number;
  status?: 'queued' | 'processing' | 'completed' | 'failed' | string;
  /** Why processing failed, when it did. */
  errorMessage?: string | null;
  pageCount?: number | null;
  classification?: string | null;
  summary?: string | null;
  extractionMethod?: string | null;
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

export interface WhatsappStatus {
  configured: boolean;
  autoReplyEnabled: boolean;
  phoneNumberId: string | null;
  webhookConfigured: boolean;
}

export interface WhatsappConversation {
  _id?: string;
  id?: string;
  customerPhone: string;
  customerName?: string | null;
  lastInboundAt?: string | null;
  lastOutboundAt?: string | null;
  lastMessagePreview?: string;
  unreadCount?: number;
  autoReplyEnabled?: boolean;
  /** False once 24h have passed since the customer last wrote. */
  withinWindow?: boolean;
}

export interface WhatsappMessage {
  _id?: string;
  id?: string;
  customerPhone: string;
  direction: 'inbound' | 'outbound';
  type?: string;
  body: string;
  status?: 'received' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  errorMessage?: string | null;
  /** True when the assistant wrote it rather than a person. */
  generated?: boolean;
  /**
   * Who sent it, if the backend records that. The backend does not yet, so
   * the app falls back to the signed-in user's name (see whatsappSenderName).
   */
  sentByName?: string | null;
  sentBy?: { name?: string | null } | null;
  createdAt?: string;
  sentAt?: string | null;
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

export interface PlanLimits {
  maxDocuments: number;
  maxFileSizeBytes: number;
  maxOcrJobsPerMonth: number;
  maxAiTokensPerMonth: number;
  maxCallMinutesPerMonth: number;
  maxReminders: number;
}

export interface Plan {
  id: 'free' | 'pro' | 'enterprise' | string;
  name: string;
  monthlyPriceUsd?: number;
  /** Absent on a backend older than the Razorpay change — not the same as 0. */
  monthlyPriceInr?: number;
  limits: PlanLimits;
  features: string[];
}

export interface UsageSummary {
  documentsCount: number;
  ocrJobsCount: number;
  remindersCount: number;
  aiTokensUsed: number;
}

export interface SubscriptionState {
  subscription: Subscription;
  plan: Plan;
  usage: UsageSummary;
}

export interface PaymentRecord {
  id?: string;
  _id?: string;
  planId?: string | null;
  provider?: string;
  status: 'succeeded' | 'pending' | 'failed';
  amountMinor?: number | null;
  currency?: string;
  providerOrderId?: string | null;
  providerPaymentId?: string | null;
  failureReason?: string | null;
  createdAt?: string;
}

/** What POST /subscriptions/checkout returns, ready for Razorpay Checkout. */
export interface CheckoutOrder {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  plan: { id: string; name: string };
}

/** The three fields Razorpay Checkout hands back on success. */
export interface RazorpayResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

/**
 * POST /calendar/events reports whether the event also reached Google.
 * It is false when the user has no connection, or the push failed.
 */
export interface CreateEventResult {
  event: CalendarEvent;
  pushedToGoogle?: boolean;
  pushError?: string | null;
}

/** Any entity the backend returns may carry `_id` instead of `id`. */
export function entityId(entity: { id?: string; _id?: string }): string {
  return entity.id ?? entity._id ?? '';
}

/** A note as the backend stores it. */
export interface ServerNote {
  _id?: string;
  id?: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}
