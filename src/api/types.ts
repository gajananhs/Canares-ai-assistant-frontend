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
  phoneNumber?: string | null;
  phoneVerified?: boolean;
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

/** POST /auth/phone/link/start — a signed-in account confirming its own number. */
export interface PhoneLinkStartResult extends PhoneOtpStartResult {
  /** True when this number is already confirmed on this account; no code was sent. */
  alreadyVerified: boolean;
  /** The number as the backend stored it (E.164, e.g. +919876543210). */
  phoneNumber: string;
}

export type PersonalCallEventType = 'missed' | 'declined' | 'answered' | 'outgoing';
export type PersonalCallbackStatus = 'none' | 'scheduled' | 'placed' | 'skipped' | 'cancelled' | 'failed';

/** One call on the user's own SIM, as their phone reported it, and what the assistant did. */
export interface PersonalCallEvent {
  id: string;
  type: PersonalCallEventType;
  phoneNumber: string | null;
  occurredAt: string;
  callbackStatus: PersonalCallbackStatus;
  /** Why a callback was skipped/cancelled/failed, e.g. 'not_a_contact'. */
  callbackReason: string | null;
  callbackDueAt: string | null;
  callbackCallId: string | null;
}

export interface PersonalCallSettings {
  personalCallBackupEnabled: boolean;
  missedCallbackEnabled: boolean;
  missedCallbackDelaySeconds: number;
  declinedCallbackEnabled: boolean;
  callbackAudience: 'everyone' | 'contacts_only';
}

/** GET /personal-calls/status — everything the "Missed & declined calls" screen shows. */
export interface PersonalCallStatus {
  settings: PersonalCallSettings;
  phoneNumber: string | null;
  phoneVerified: boolean;
  /** The assistant's own number: callers are rung back from it, and it is where
   *  the carrier's "forward when busy" should point. Null until one is set up. */
  assistantNumber: string | null;
  /** Where call-backs come from; absent on an older server. */
  callbackNumber?: string | null;
  /** True when declined calls are forwarded to the assistant instead of rung back. */
  declinedForwarded?: boolean;
  callingConfigured: boolean;
  device: { label: string | null; platform: string; registeredAt: string | null; lastEventAt: string | null } | null;
  recentEvents: PersonalCallEvent[];
}

export interface PhoneOtpStartResult {
  status: string;
  /** True while Twilio Verify has no Verify Service configured yet — the
   *  code was written to the backend's logs instead of texted. */
  devMode: boolean;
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

export type TaskStatus = 'open' | 'in_progress' | 'review' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface Task {
  id?: string;
  _id?: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueAtUtc?: string | null;
  completedAt?: string | null;
  /** Set when this task is a subtask of another task of the same user. */
  parentTaskId?: string | null;
  createdAt?: string;
}

export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly';
export type ReminderStatus = 'scheduled' | 'completed' | 'cancelled';
export type EscalationStatus = 'none' | 'scheduled' | 'called' | 'skipped';
/** 'general' is an everyday reminder; the other three are bill-type reminders,
 *  segregated from "general" ones in the Reminders tab. */
export type ReminderCategory = 'general' | 'emi' | 'insurance' | 'utility';

export interface Reminder {
  id?: string;
  _id?: string;
  title: string;
  rawNaturalText?: string | null;
  scheduledAtUtc: string;
  timezone: string;
  recurrenceRule: RecurrenceRule;
  category?: ReminderCategory;
  status: ReminderStatus;
  createdAt?: string;
  /** If true and the reminder's notification goes unread, the backend calls the user. */
  callEscalationEnabled?: boolean;
  /** Seconds to wait for the notification to be read before placing that call. */
  escalationDelaySeconds?: number;
  escalationStatus?: EscalationStatus;
}

export interface ParsedReminder {
  title: string;
  scheduledAtUtc: string;
  timezone?: string;
  recurrenceRule?: RecurrenceRule;
  category?: ReminderCategory;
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
  metadata?: { recordingUrl?: string };
}

export interface Contact {
  id?: string;
  _id?: string;
  name: string;
  phoneNumber: string;
  notes?: string;
  vipRouting: 'ai_handle' | 'forward' | 'block';
}

export interface SmsMessage {
  id?: string;
  _id?: string;
  direction: 'inbound' | 'outbound';
  fromNumber: string;
  toNumber: string;
  body: string;
  status?: string;
  createdAt?: string;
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
  /** False when the user switched off the call before the event. */
  callEscalationEnabled?: boolean;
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
  /** False when the backend has no GOOGLE_OAUTH_* credentials set — the browser-redirect flow. */
  googleOAuthConfigured: boolean;
  /** False when the backend has no GOOGLE_SIGNIN_WEB_CLIENT_* credentials set — the native flow. */
  googleSigninConfigured: boolean;
  connections: CalendarConnection[];
}

export interface WhatsappStatus {
  configured: boolean;
  autoReplyEnabled: boolean;
  phoneNumberId: string | null;
  webhookConfigured: boolean;
}

/**
 * A verified link between this account and one WhatsApp number — a separate
 * concept from the shared customer-inbox conversations above. Once verified
 * (`phone` set), messages from that number reach this user's own Agent
 * Orchestrator instead of the shared inbox. See backend AGENT.md, "WhatsApp
 * as an agent channel".
 */
export interface WhatsappLink {
  _id?: string;
  id?: string;
  phone: string | null;
  pendingPhone: string | null;
  status: 'pending' | 'verified' | 'revoked';
  agentThreadId?: string | null;
  linkedAt?: string | null;
  notifyOnRunCompleted: boolean;
  notifyOnApprovalRequired: boolean;
}

export interface WhatsappLinkRequestResult {
  status: WhatsappLink['status'];
  pendingPhone: string;
  codeExpiresAt: string;
}

/**
 * A customer business's own WhatsApp number, connected through Meta
 * Embedded Signup (see app/whatsapp-connect.tsx) — distinct from both the
 * shared customer-support inbox above and the personal agent link: this is
 * a *customer's* number, connected under this CanaresAI account so the
 * customer can be onboarded as a WhatsApp-reselling SaaS tenant.
 */
export interface WhatsappTenantAccount {
  _id?: string;
  id?: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  status: 'pending' | 'active' | 'disabled';
  connectedAt: string | null;
  lastError: string | null;
}

export interface WhatsappEmbeddedSignupConfig {
  configured: boolean;
  appId: string | null;
  configId: string | null;
  graphVersion: string;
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

/* ------------------------------------------------------------------------ *
 * Agent (src/modules/agent + src/services/agent on the backend). Field
 * names and enums below are mirrored exactly from agent.model.js,
 * agent.controller.js and registry.js — not guessed.
 * ------------------------------------------------------------------------ */

export type AgentRunStatus =
  | 'queued'
  | 'running'
  | 'awaiting_approval'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

/** Statuses from which cancelRun/decideApproval are accepted by the backend. */
export const ACTIVE_AGENT_RUN_STATUSES: AgentRunStatus[] = ['queued', 'running', 'awaiting_approval'];

export type AgentAutonomy = 'ask_sensitive' | 'ask_all';
export type AgentToolRisk = 'read' | 'write' | 'sensitive';
export type AgentStepType = 'plan' | 'tool_call' | 'final';
export type AgentStepStatus =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'failed_verification'
  | 'outcome_unknown'
  | 'skipped';
export type AgentApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired';

/** GET /agent/tools — one entry per tool in the registry. */
export interface AgentTool {
  name: string;
  description: string;
  risk: AgentToolRisk;
  idempotent?: boolean;
  parameters?: Record<string, unknown>;
}

export interface AgentPlanStep {
  description: string;
  riskHint?: string;
}

export interface AgentPlan {
  multiStep: boolean;
  steps: AgentPlanStep[];
}

export interface AgentRun {
  _id?: string;
  id?: string;
  userId?: string;
  threadId: string;
  goal: string;
  status: AgentRunStatus;
  autonomy: AgentAutonomy;
  plan?: AgentPlan | null;
  stepCount: number;
  tokensUsed: number;
  finalAnswer?: string | null;
  /** e.g. 'max_steps' | 'failed_verification' | 'timeout' | 'model_error' | 'outcome_unknown' | 'cancelled_by_user'. */
  terminationReason?: string | null;
  error?: string | null;
  heartbeatAt?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  requestId?: string | null;
  clientKey?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AgentStep {
  _id?: string;
  id?: string;
  runId: string;
  index: number;
  type: AgentStepType;
  toolName?: string | null;
  risk?: AgentToolRisk | null;
  args?: Record<string, unknown> | null;
  status: AgentStepStatus;
  resultSummary?: string | null;
  resultPayload?: unknown;
  error?: string | null;
  attempt?: number;
  latencyMs?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AgentApproval {
  _id?: string;
  id?: string;
  userId?: string;
  runId: string;
  stepId: string;
  toolName: string;
  args: Record<string, unknown>;
  argsHash: string;
  summary?: string;
  risk: AgentToolRisk;
  editedArgs?: Record<string, unknown> | null;
  status: AgentApprovalStatus;
  decidedAt?: string | null;
  note?: string | null;
  expiresAt: string;
  createdAt?: string;
}

export interface AgentThread {
  _id?: string;
  id?: string;
  title: string;
  summary?: string;
  messageCount: number;
  lastMessageAt?: string | null;
  createdAt?: string;
}

export interface AgentMessage {
  _id?: string;
  id?: string;
  threadId: string;
  runId?: string | null;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: string;
}

export interface AgentThreadDetail {
  thread: AgentThread;
  messages: AgentMessage[];
}

/** What POST /agent/runs returns — not the full run, just enough to start polling it. */
export interface CreateAgentRunResult {
  runId: string;
  threadId: string;
  status: AgentRunStatus;
}

export type CircleItemType = 'reminder' | 'call' | 'event' | 'task';

export interface CircleGroup {
  id: string;
  name: string;
  members: { userId: string; name: string }[];
}

/** GET /circle — everything the Circle tab shows. */
export interface CircleOverview {
  phoneVerified: boolean;
  friends: { linkId: string; userId: string; name: string; phoneNumber: string | null }[];
  incoming: { linkId: string; userId: string; name: string; phoneNumber: string | null }[];
  outgoing: { linkId: string; phoneNumber: string; declined: boolean }[];
  groups: CircleGroup[];
}

export interface BroadcastContact {
  id: string;
  name: string;
  phoneNumber: string;
}

export interface BroadcastInput {
  to: { all: true } | { letters: string[] } | { ids: string[] };
  kind: 'reminder' | 'event' | 'task' | 'note' | 'invitation';
  message: string;
  via: ('whatsapp' | 'call')[];
  at: string | null;
}

export interface Broadcast {
  id: string;
  kind: BroadcastInput['kind'] | 'pitch';
  message: string;
  via: BroadcastInput['via'];
  scheduledAtUtc: string;
  status: 'scheduled' | 'sending' | 'done' | 'cancelled';
  total: number;
  whatsapp: { sent: number; failed: number } | null;
  call: { sent: number; failed: number } | null;
  failures: { name: string; channel: 'whatsapp' | 'call'; error: string }[];
}

/** The 90-day planner: a day, a week, a month and the journal's front pages. */
export interface PlanItem {
  text: string;
  done: boolean;
}
export interface PlanTodo extends PlanItem {
  list: 'work' | 'personal';
}
export interface PlanDay {
  morning: string;
  /** One line per hour, 6 am first. */
  schedule: string[];
  todos: PlanTodo[];
  calls: PlanItem[];
  emails: PlanItem[];
  appointments: PlanItem[];
  breakfast: string;
  lunch: string;
  dinner: string;
  water: number;
  notes: string;
  rating: '' | 'ok' | 'good' | 'awesome';
  tomorrow: string;
  exercise: boolean;
  relaxation: boolean;
  meditation: boolean;
}
export interface PlanWeek {
  days: string[];
  top: string[];
  todos: PlanItem[];
  habits: { name: string; days: boolean[] }[];
  menu: { breakfast: string; lunch: string; dinner: string }[];
  market: PlanItem[];
  lookingForward: string;
  expenses: { item: string; amounts: number[] }[];
}
export interface PlanMonth {
  dates: Record<string, string>;
  side: string;
  todo: string;
  important: string;
}
export interface PlanGoal {
  why: string;
  achieveBy: string;
  week: string;
  month: string;
  nextLabel: string;
  next: string;
}
export interface PlanCycle {
  startDate: string;
  statement: string;
  ideas: string[];
  goals: PlanGoal[];
  areas: { area: string; short: string; mid: string; long: string }[];
  checkins: string[];
}
export interface PlanPage {
  date: string;
  weekStart: string;
  month: string;
  areas: string[];
  cycle: PlanCycle | null;
  day: PlanDay;
  week: PlanWeek;
  monthPage: PlanMonth;
  carry: PlanTodo[];
  filled: string[];
}
