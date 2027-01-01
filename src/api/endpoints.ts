import { api, fetchPrivateFile, SLOW_TIMEOUT_MS, unwrapList, unwrapObject } from './client';
import type {
  Broadcast,
  BroadcastContact,
  BroadcastInput,
  CircleItemType,
  CircleOverview,
  ServerNote,
  AssistReply,
  AuthSession,
  PhoneOtpStartResult,
  PhoneLinkStartResult,
  PersonalCallSettings,
  PersonalCallStatus,
  CalendarConnection,
  CalendarConnectionsResponse,
  CalendarEvent,
  CheckoutOrder,
  CreateEventResult,
  PaymentRecord,
  Plan,
  RazorpayResult,
  SubscriptionState,
  WhatsappConversation,
  WhatsappLink,
  WhatsappLinkRequestResult,
  WhatsappMessage,
  WhatsappStatus,
  WhatsappEmbeddedSignupConfig,
  WhatsappTenantAccount,
  Call,
  Contact,
  SmsMessage,
  DocumentItem,
  HealthStatus,
  NotificationItem,
  ParsedReminder,
  RecurrenceRule,
  Reminder,
  ReminderCategory,
  Task,
  TaskPriority,
  TaskStatus,
  Subscription,
  User,
  AgentApproval,
  AgentApprovalStatus,
  AgentAutonomy,
  AgentRun,
  AgentRunStatus,
  AgentStep,
  AgentThread,
  AgentThreadDetail,
  AgentTool,
  CreateAgentRunResult,
  PlanCycle,
  PlanDay,
  PlanMonth,
  PlanPage,
  PlanWeek,
} from './types';

/** One function per backend endpoint, grouped by module. */

export const health = {
  check: () => api.get<HealthStatus>('/health', { anonymous: true }),
};

export const auth = {
  register: (input: { email: string; password: string; name: string; timezone?: string; locale?: string }) =>
    api.post<AuthSession>('/auth/register', input, { anonymous: true }),
  login: (input: { email: string; password: string }) =>
    api.post<AuthSession>('/auth/login', input, { anonymous: true }),
  logout: () => api.post<{ loggedOut: boolean }>('/auth/logout'),
  me: () => api.get<unknown>('/auth/me').then((d) => unwrapObject<User>(d, 'user')),
  verifyEmail: (input: { email: string; code: string }) =>
    api.post<{ verified: boolean; user: User | null }>('/auth/verify-email', input, { anonymous: true }),
  resendVerification: (email: string) =>
    api.post<{ sent: boolean; verificationHint?: { otpCode: string } }>(
      '/auth/resend-verification',
      { email },
      { anonymous: true }
    ),
  forgotPassword: (email: string) =>
    api.post<{ sent: boolean }>('/auth/forgot-password', { email }, { anonymous: true }),
  resetPassword: (input: { token: string; newPassword: string }) =>
    api.post<{ reset: boolean }>('/auth/reset-password', input, { anonymous: true }),
  requestPhoneOtp: (phoneNumber: string) =>
    api.post<PhoneOtpStartResult>('/auth/phone/start', { phoneNumber }, { anonymous: true }),
  verifyPhoneOtp: (input: { phoneNumber: string; code: string; name?: string }) =>
    api.post<AuthSession & { isNewUser: boolean }>('/auth/phone/verify', input, { anonymous: true }),
  /** Starts confirming a mobile number on the account that is already signed
   *  in (email or Google) — see app/verify-phone.tsx. */
  linkPhoneStart: (phoneNumber: string) =>
    api.post<PhoneLinkStartResult>('/auth/phone/link/start', { phoneNumber }),
  linkPhoneVerify: (input: { phoneNumber: string; code: string }) =>
    api.post<{ verified: boolean; user: User }>('/auth/phone/link/verify', input),
  /** Signs in (or signs up on first use) with the ID token Google's
   *  implicit flow hands back — see src/auth/useGoogleSignIn.ts. */
  googleSignIn: (idToken: string) =>
    api.post<AuthSession & { isNewUser: boolean }>('/auth/google', { idToken }, { anonymous: true }),
};

export const users = {
  profile: () => api.get<User>('/users/profile'),
  updateProfile: (input: Partial<Pick<User, 'name' | 'timezone' | 'locale'>>) =>
    api.put<User>('/users/profile', input),
  settings: () => api.get<Record<string, unknown>>('/users/settings'),
  updateSettings: (input: Record<string, unknown>) => api.put<Record<string, unknown>>('/users/settings', input),
  exportData: () => api.get<Record<string, unknown>>('/users/export'),
};

export const reminders = {
  list: () => api.get<unknown>('/reminders').then((d) => unwrapList<Reminder>(d, 'reminders')),
  get: (id: string) => api.get<Reminder>(`/reminders/${id}`),
  create: (input: {
    title: string;
    scheduledAtUtc: string;
    timezone?: string;
    recurrenceRule?: RecurrenceRule;
    category?: ReminderCategory;
    rawNaturalText?: string | null;
    callEscalationEnabled?: boolean;
    escalationDelaySeconds?: number;
  }) => api.post<Reminder>('/reminders', input),
  /** Natural-language parse, e.g. "call Ramji tomorrow at 10". */
  parse: (text: string, timezone?: string) =>
    api.post<ParsedReminder>('/reminders/parse', { text, ...(timezone ? { timezone } : {}) }),
  update: (id: string, input: Partial<Reminder>) => api.put<Reminder>(`/reminders/${id}`, input),
  complete: (id: string) => api.patch<Reminder>(`/reminders/${id}/complete`),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/reminders/${id}`),
};

export const tasks = {
  list: (params?: { q?: string; status?: TaskStatus; topLevelOnly?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.q) query.set('q', params.q);
    if (params?.status) query.set('status', params.status);
    if (params?.topLevelOnly) query.set('topLevelOnly', 'true');
    const qs = query.toString();
    return api.get<unknown>(`/tasks${qs ? `?${qs}` : ''}`).then((d) => unwrapList<Task>(d, 'tasks'));
  },
  get: (id: string) =>
    api.get<{ task: Task; subtasks: Task[] }>(`/tasks/${encodeURIComponent(id)}`),
  create: (input: {
    title: string;
    description?: string;
    priority?: TaskPriority;
    dueAtUtc?: string | null;
    parentTaskId?: string | null;
  }) => api.post<{ task: Task }>('/tasks', input).then((d) => d.task),
  update: (id: string, input: Partial<Task>) =>
    api.put<{ task: Task }>(`/tasks/${encodeURIComponent(id)}`, input).then((d) => d.task),
  complete: (id: string) =>
    api.patch<{ task: Task }>(`/tasks/${encodeURIComponent(id)}/complete`).then((d) => d.task),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/tasks/${encodeURIComponent(id)}`),
};

export const calls = {
  list: () => api.get<unknown>('/calls').then((d) => unwrapList<Call>(d, 'calls')),
  get: (id: string) => api.get<Call>(`/calls/${id}`),
  remove: (id: string) => api.del<unknown>(`/calls/${encodeURIComponent(id)}`),
  transcript: (id: string) => api.get<Record<string, unknown>>(`/calls/${id}/transcript`),
  summary: (id: string) => api.get<Record<string, unknown>>(`/calls/${id}/summary`),
  summarize: (id: string) => api.post<Record<string, unknown>>(`/calls/${id}/summarize`),
  recordingLink: (id: string) => api.get<{ url: string }>(`/calls/${id}/recording-link`),
  /** Runs the AI call assistant against a typed utterance — no telephony needed. */
  simulate: (input: {
    callerNumber: string;
    utterance: string;
    receiverNumber?: string;
    durationSeconds?: number;
  }) => api.post<Call>('/calls/simulate', input),
  /** Places a real outbound call via Twilio — the callee hears the same AI assistant. */
  placeCall: (input: { contactId?: string; phoneNumber?: string; message?: string }) =>
    api.post<{ call: Call }>('/calls/outbound', input).then((d) => d.call),
  contacts: () => api.get<unknown>('/calls/contacts').then((d) => unwrapList<Contact>(d, 'contacts')),
  createContact: (input: {
    name: string;
    phoneNumber: string;
    notes?: string;
    vipRouting?: Contact['vipRouting'];
  }) => api.post<Contact>('/calls/contacts', input),
  /** Many at once, from the web's Excel upload. */
  bulkContacts: (contacts: { name: string; phoneNumber: string; notes: string }[]) =>
    api.post<{ added: number; duplicates: number; invalid: { row: number; name: string; reason: string }[] }>(
      '/calls/contacts/bulk',
      { contacts }
    ),
  deleteContact: (id: string) => api.del<{ deleted: boolean }>(`/calls/contacts/${id}`),
  /** Used by the contact's long-press menu to flip VIP-routing / blocklist
   *  state — same field createContact already writes, just changed later. */
  updateContact: (id: string, input: { vipRouting?: Contact['vipRouting']; notes?: string }) =>
    api.patch<Contact>(`/calls/contacts/${id}`, input),
};

export const callSettings = {
  get: () => api.get<Record<string, unknown>>('/call-settings'),
  update: (input: Record<string, unknown>) => api.put<Record<string, unknown>>('/call-settings', input),
  addFaq: (input: { question: string; answer: string }) =>
    api.post<Record<string, unknown>>('/call-settings/faqs', input),
  deleteFaq: (id: string) => api.del<{ deleted: boolean }>(`/call-settings/faqs/${id}`),
  /**
   * Free-text in, Gemini-generated reply out, with the intent and the action
   * the backend's policy layer allowed. Stateless — it holds no conversation
   * history, so each message stands alone.
   */
  assist: (utterance: string, callerTimezone?: string) =>
    api.post<AssistReply>(
      '/call-settings/assist-intent',
      { utterance, ...(callerTimezone ? { callerTimezone } : {}) },
      // A cold instance plus a model round-trip is the slowest call in the app.
      { timeoutMs: SLOW_TIMEOUT_MS }
    ),
};

/**
 * "Missed & declined calls": the assistant covering the user's own SIM — see
 * app/settings/call-cover.tsx and src/lib/callMonitor.ts.
 */
export const personalCalls = {
  status: () => api.get<PersonalCallStatus>('/personal-calls/status'),
  updateSettings: (input: Partial<PersonalCallSettings>) =>
    api.put<PersonalCallStatus>('/personal-calls/settings', input),
  /** Issues this phone its reporting token. Returned once; registering again
   *  replaces it, which signs any previously set-up phone out. */
  registerDevice: (input: { label?: string | null }) =>
    api.post<{ deviceToken: string; reportPath: string }>('/personal-calls/device', input),
  unregisterDevice: () => api.del<{ removed: boolean }>('/personal-calls/device'),
};

/** Friends and groups. Every change returns the whole overview. */
export const circle = {
  overview: () => api.get<CircleOverview>('/circle'),
  request: (phoneNumber: string) => api.post<CircleOverview>('/circle/requests', { phoneNumber }),
  accept: (linkId: string) => api.post<CircleOverview>(`/circle/requests/${encodeURIComponent(linkId)}/accept`, {}),
  reject: (linkId: string) => api.post<CircleOverview>(`/circle/requests/${encodeURIComponent(linkId)}/reject`, {}),
  remove: (linkId: string) => api.del<CircleOverview>(`/circle/links/${encodeURIComponent(linkId)}`),
  createGroup: (input: { name: string; memberIds: string[] }) => api.post<CircleOverview>('/circle/groups', input),
  updateGroup: (id: string, input: { name: string; memberIds: string[] }) =>
    api.put<CircleOverview>(`/circle/groups/${encodeURIComponent(id)}`, input),
  deleteGroup: (id: string) => api.del<CircleOverview>(`/circle/groups/${encodeURIComponent(id)}`),
  send: (id: string, input: { title: string; types: CircleItemType[]; at: string | null; includeMe: boolean }) =>
    api.post<{ results: { userId: string; name: string; ok: boolean; errors: string[] }[] }>(
      `/circle/groups/${encodeURIComponent(id)}/send`,
      input
    ),
};

/** One message to the user's own contacts by WhatsApp and/or phone call. */
export const broadcasts = {
  /** An Excel sheet where each person has their own words and time. */
  sendSheet: (input: {
    kind: 'reminder' | 'pitch';
    rows: { name: string; phoneNumber: string; message: string; at: string | null; via: ('call' | 'whatsapp')[] }[];
  }) => api.post<{ scheduled: number; contactsAdded: number }>('/broadcasts/bulk', input),
  contacts: () => api.get<{ contacts: BroadcastContact[] }>('/broadcasts/contacts').then((d) => d.contacts),
  list: () => api.get<{ broadcasts: Broadcast[] }>('/broadcasts').then((d) => d.broadcasts),
  send: (input: BroadcastInput) => api.post<Broadcast>('/broadcasts', input),
  cancel: (id: string) => api.post<Broadcast>(`/broadcasts/${encodeURIComponent(id)}/cancel`, {}),
};

export const sms = {
  list: () => api.get<unknown>('/sms').then((d) => unwrapList<SmsMessage>(d, 'messages')),
  send: (input: { to: string; body: string }) =>
    api.post<{ message: SmsMessage }>('/sms/send', input).then((d) => d.message),
};

export const verify = {
  /** Starts a phone-number OTP challenge (SMS or voice call). */
  start: (phoneNumber: string, channel: 'sms' | 'call' = 'sms') =>
    api.post<{ status: string }>('/verify/start', { phoneNumber, channel }),
  /** Checks the code the person read back. */
  check: (phoneNumber: string, code: string) =>
    api.post<{ valid: boolean; status: string }>('/verify/check', { phoneNumber, code }),
};

export const documents = {
  list: () => api.get<unknown>('/documents').then((d) => unwrapList<DocumentItem>(d, 'documents')),
  get: (id: string) => api.get<DocumentItem>(`/documents/${id}`),
  status: (id: string) => api.get<{ status: string }>(`/documents/${id}/status`),
  analyze: (id: string) => api.post<Record<string, unknown>>(`/documents/${id}/analyze`),
  summary: (id: string) => api.get<Record<string, unknown>>(`/documents/${id}/summary`),
  content: (id: string) => fetchPrivateFile(`/documents/${id}/content`),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/documents/${id}`),
  // SLOW_TIMEOUT_MS, not the default: this is the one request that can stack
  // a Render cold-start wait (up to ~a minute) on top of real file-transfer
  // time, unlike every other request here which only waits on the former.
  upload: (form: FormData, onUploadProgress?: (fraction: number) => void) =>
    api.upload<DocumentItem>('/documents/upload', form, { timeoutMs: SLOW_TIMEOUT_MS, onUploadProgress }),
};

export const documentChats = {
  list: () =>
    api.get<unknown>('/document-chats').then((d) => unwrapList<Record<string, unknown>>(d, 'chats')),
  // Backend expects documentIds as an array (createChatSchema), even for a
  // single-document chat — see documentChat.validator.js.
  create: (input: { documentId: string; title?: string }) =>
    api.post<Record<string, unknown>>('/document-chats', {
      documentIds: [input.documentId],
      title: input.title,
    }),
  get: (id: string) => api.get<Record<string, unknown>>(`/document-chats/${id}`),
  ask: (id: string, question: string) =>
    api.post<Record<string, unknown>>(`/document-chats/${id}/messages`, { question }),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/document-chats/${id}`),
};

export const ocr = {
  list: () => api.get<unknown>('/ocr').then((d) => unwrapList<Record<string, unknown>>(d, 'jobs')),
  get: (id: string) => api.get<Record<string, unknown>>(`/ocr/${id}`),
  upload: (form: FormData) =>
    api.upload<Record<string, unknown>>('/ocr/upload', form, { timeoutMs: SLOW_TIMEOUT_MS }),
  reprocess: (id: string) => api.post<Record<string, unknown>>(`/ocr/${id}/reprocess`),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/ocr/${id}`),
};

export const calendar = {
  events: () => api.get<unknown>('/calendar/events').then((d) => unwrapList<CalendarEvent>(d, 'events')),
  createEvent: (input: {
    title: string;
    startAt: string;
    endAt: string;
    description?: string;
    timezone?: string;
    callEscalationEnabled?: boolean;
  }) => api.post<CreateEventResult>('/calendar/events', input),
  updateEvent: (id: string, input: Partial<CalendarEvent>) =>
    api.put<CalendarEvent>(`/calendar/events/${id}`, input),
  deleteEvent: (id: string) => api.del<{ deleted: boolean }>(`/calendar/events/${id}`),
  /**
   * Returns { googleOAuthConfigured, connections } — the flag matters, so this
   * one is NOT unwrapped to a bare list.
   */
  connections: () => api.get<CalendarConnectionsResponse>('/calendar/connections'),
  /**
   * Returns the Google consent URL to send the user to. Web only — see
   * googleConnectNative. Pass `popup: true` when the caller will open this
   * URL in a popup window rather than redirecting the full tab — the
   * backend embeds that into the signed OAuth state so its callback can
   * tell the frontend's /events page to close itself once it lands there
   * (see useGoogleCalendarConnect.web.ts).
   */
  googleConnect: (options?: { popup?: boolean }) =>
    api.get<{ authUrl: string }>(`/calendar/google/connect${options?.popup ? '?popup=1' : ''}`),
  /**
   * Native counterpart of googleConnect: hands the backend the serverAuthCode
   * the device's own native Google account picker returned (see
   * useGoogleCalendarConnect in src/auth), no browser involved.
   */
  googleConnectNative: (serverAuthCode: string) =>
    api.post<{ connected: boolean; connection: CalendarConnection }>('/calendar/google/connect-native', {
      serverAuthCode,
    }),
  /** Queues a background pull from Google; returns 202 before it finishes. */
  sync: () => api.post<{ status: string; connectionId: string }>('/calendar/sync'),
};

export const notifications = {
  list: () =>
    api.get<unknown>('/notifications').then((d) => unwrapList<NotificationItem>(d, 'notifications')),
  markRead: (id: string) => api.patch<NotificationItem>(`/notifications/${id}/read`),
  preferences: () => api.get<Record<string, unknown>>('/notifications/preferences'),
  updatePreferences: (input: Record<string, unknown>) =>
    api.put<Record<string, unknown>>('/notifications/preferences', input),
  registerPushToken: (input: { token: string; platform: 'ios' | 'android' | 'web' }) =>
    api.post<Record<string, unknown>>('/notifications/push-token', input),
  unregisterPushToken: (token: string) => api.del<{ removed: boolean }>('/notifications/push-token', { token }),
  /** Real, queryable evidence — not inferred from the OS permission — of
   *  whether this account is opted in, how many devices are actually
   *  registered, and what happened the last time a push was attempted. */
  pushStatus: () =>
    api.get<{
      pushEnabledPreference: boolean;
      deviceTokenCount: number;
      lastPushDelivery: { status: 'queued' | 'delivered' | 'failed'; createdAt: string; deliveredAt: string | null } | null;
    }>('/notifications/push-status'),
  /** Dispatches one real notification end-to-end so a person can confirm
   *  push actually reaches this device right now. */
  sendTestPush: () => api.post<{ sent: boolean }>('/notifications/test-push'),
  /** The VAPID public key to pass into PushManager.subscribe — not secret, safe to fetch unauthenticated-ly in spirit, but this still goes through the normal authed client. */
  webPushPublicKey: () => api.get<{ publicKey: string | null }>('/notifications/web-push-public-key'),
  registerWebPushSubscription: (input: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
    expirationTime?: number | null;
  }) => api.post<Record<string, unknown>>('/notifications/web-push-subscription', input),
  unregisterWebPushSubscription: (endpoint: string) =>
    api.del<{ removed: boolean }>('/notifications/web-push-subscription', { endpoint }),
};

export const subscriptions = {
  plans: () => api.get<unknown>('/subscriptions/plans').then((d) => unwrapList<Plan>(d, 'plans')),
  /** Returns { subscription, plan, usage } together — all three are useful. */
  current: () => api.get<SubscriptionState>('/subscriptions/current'),
  payments: () =>
    api.get<unknown>('/subscriptions/payments').then((d) => unwrapList<PaymentRecord>(d, 'payments')),
  /** Step 1 of a paid upgrade: the server creates the order and sets the price. */
  checkout: (planId: string) => api.post<CheckoutOrder>('/subscriptions/checkout', { planId }),
  /** Step 2: hand Razorpay's three fields back for signature verification. */
  verifyPayment: (result: RazorpayResult) =>
    api.post<SubscriptionState & { alreadyProcessed?: boolean }>('/subscriptions/verify-payment', result),
  /** Only admins may move to a paid plan this way; everyone else uses checkout. */
  changePlan: (planId: string) => api.post<Subscription>('/subscriptions/change-plan', { planId }),
};

export const notes = {
  list: () => api.get<unknown>('/notes').then((d) => unwrapList<ServerNote>(d, 'notes')),
  create: (input: { title?: string; body?: string }) =>
    api.post<{ note: ServerNote }>('/notes', input).then((d) => d.note),
  update: (id: string, input: { title?: string; body?: string }) =>
    api.put<{ note: ServerNote }>(`/notes/${encodeURIComponent(id)}`, input).then((d) => d.note),
  remove: (id: string) => api.del<unknown>(`/notes/${encodeURIComponent(id)}`),
};

export const whatsapp = {
  status: () => api.get<WhatsappStatus>('/whatsapp/status'),
  conversations: () =>
    api
      .get<unknown>('/whatsapp/conversations')
      .then((d) => unwrapList<WhatsappConversation>(d, 'conversations')),
  messages: (phone: string) =>
    api.get<{ conversation: WhatsappConversation; messages: WhatsappMessage[] }>(
      `/whatsapp/conversations/${encodeURIComponent(phone)}/messages`
    ),
  send: (input: { to: string; body?: string; templateName?: string; languageCode?: string; reminder?: string }) =>
    api.post<{ message: WhatsappMessage }>('/whatsapp/send', input),
  /** Removes a chat and its messages from the app (not from the other phone). */
  remove: (phone: string) => api.del<{ deleted: boolean }>(`/whatsapp/conversations/${encodeURIComponent(phone)}`),
};

/**
 * The agent channel (Task 7) — a verified link between this account and one
 * WhatsApp number, separate from the shared customer-inbox endpoints above.
 */
export const whatsappLink = {
  get: () => api.get<{ link: WhatsappLink | null }>('/whatsapp/link').then((d) => d.link),
  request: (phone: string) => api.post<WhatsappLinkRequestResult>('/whatsapp/link', { phone }),
  unlink: () => api.del<{ link: WhatsappLink | null }>('/whatsapp/link').then((d) => d.link),
  updateNotifications: (patch: { notifyOnRunCompleted?: boolean; notifyOnApprovalRequired?: boolean }) =>
    api.patch<{ link: WhatsappLink | null }>('/whatsapp/link/notifications', patch).then((d) => d.link),
};

/**
 * Embedded Signup — customer businesses connecting their own WhatsApp
 * number under this account (see app/whatsapp-connect.tsx, which is the
 * only thing that calls `complete`; the app itself just links out to that
 * page and lists what's been connected).
 */
export const whatsappEmbeddedSignup = {
  config: () => api.get<WhatsappEmbeddedSignupConfig>('/whatsapp/embedded-signup/config'),
  accounts: () =>
    api
      .get<unknown>('/whatsapp/embedded-signup/accounts')
      .then((d) => unwrapList<WhatsappTenantAccount>(d, 'accounts')),
  complete: (input: { code: string; wabaId: string; phoneNumberId: string }) =>
    api
      .post<{ account: WhatsappTenantAccount }>('/whatsapp/embedded-signup/complete', input)
      .then((d) => d.account),
};

export const agent = {
  /** Audio for a short piece of text, in the voice used on calls. */
  speech: (text: string) => api.post<{ path: string }>('/agent/speech', { text }),
  tools: () => api.get<unknown>('/agent/tools').then((d) => unwrapList<AgentTool>(d, 'tools')),
  /**
   * 202 on a genuinely new run, 200 when `clientKey` matched an existing one
   * (the backend returns the same runId either way) — a cold Render instance
   * plus the planning call is the slowest thing in the app.
   */
  createRun: (input: {
    message: string;
    threadId?: string;
    mode?: 'auto' | 'plan_only';
    clientKey?: string;
    autonomy?: AgentAutonomy;
    /** Document id(s) just uploaded via the composer's attachment picker in this
     *  same turn, so the agent knows what was attached instead of guessing from
     *  the message text alone (see the Assistant screen's attachment flow). */
    documentIds?: string[];
  }) => api.post<CreateAgentRunResult>('/agent/runs', input, { timeoutMs: SLOW_TIMEOUT_MS }),
  listRuns: (query?: { status?: AgentRunStatus; cursor?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (query?.status) qs.set('status', query.status);
    if (query?.cursor) qs.set('cursor', query.cursor);
    if (query?.limit) qs.set('limit', String(query.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return api.get<unknown>(`/agent/runs${suffix}`).then((d) => unwrapList<AgentRun>(d, 'runs'));
  },
  getRun: (id: string) => api.get<AgentRun>(`/agent/runs/${id}`),
  getRunSteps: (id: string) =>
    api.get<unknown>(`/agent/runs/${id}/steps`).then((d) => unwrapList<AgentStep>(d, 'steps')),
  cancelRun: (id: string) => api.post<AgentRun>(`/agent/runs/${id}/cancel`),
  retryRun: (id: string) => api.post<AgentRun>(`/agent/runs/${id}/retry`),
  listApprovals: (status?: AgentApprovalStatus) =>
    api
      .get<unknown>(`/agent/approvals${status ? `?status=${status}` : ''}`)
      .then((d) => unwrapList<AgentApproval>(d, 'approvals')),
  getApproval: (id: string) => api.get<AgentApproval>(`/agent/approvals/${id}`),
  decideApproval: (
    id: string,
    input: { decision: 'approve' | 'reject'; editedArgs?: Record<string, unknown>; note?: string }
  ) => api.post<AgentApproval>(`/agent/approvals/${id}/decision`, input),
  listThreads: () => api.get<unknown>('/agent/threads').then((d) => unwrapList<AgentThread>(d, 'threads')),
  getThread: (id: string) => api.get<AgentThreadDetail>(`/agent/threads/${id}`),
  renameThread: (id: string, title: string) => api.patch<AgentThread>(`/agent/threads/${id}`, { title }),
  removeThread: (id: string) => api.del<{ deleted: boolean; threadId: string }>(`/agent/threads/${id}`),
};

export const backend = {
  health,
  auth,
  users,
  reminders,
  calls,
  callSettings,
  personalCalls,
  documents,
  documentChats,
  ocr,
  calendar,
  notifications,
  subscriptions,
  whatsapp,
  agent,
};

/** The 90-day planner. Each save replaces that one page. */
export const planner = {
  page: (date: string) => api.get<PlanPage>(`/planner?date=${date}`),
  saveDay: (date: string, day: PlanDay) => api.put<PlanDay>(`/planner/days/${date}`, day),
  saveWeek: (date: string, week: PlanWeek) => api.put<PlanWeek>(`/planner/weeks/${date}`, week),
  saveMonth: (date: string, month: PlanMonth) => api.put<PlanMonth>(`/planner/months/${date}`, month),
  saveCycle: (cycle: PlanCycle) => api.put<PlanCycle>('/planner/cycle', cycle),
};
