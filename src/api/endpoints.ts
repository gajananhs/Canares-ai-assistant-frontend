import { api } from './client';
import type {
  AuthSession,
  Call,
  Contact,
  DocumentItem,
  HealthStatus,
  NotificationItem,
  ParsedReminder,
  RecurrenceRule,
  Reminder,
  Subscription,
  User,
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
  me: () => api.get<User>('/auth/me'),
  verifyEmail: (input: { email: string; code: string }) =>
    api.post<{ verified: boolean; user: User | null }>('/auth/verify-email', input, { anonymous: true }),
  forgotPassword: (email: string) =>
    api.post<{ sent: boolean }>('/auth/forgot-password', { email }, { anonymous: true }),
  resetPassword: (input: { token: string; newPassword: string }) =>
    api.post<{ reset: boolean }>('/auth/reset-password', input, { anonymous: true }),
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
  list: () => api.get<Reminder[]>('/reminders'),
  get: (id: string) => api.get<Reminder>(`/reminders/${id}`),
  create: (input: {
    title: string;
    scheduledAtUtc: string;
    timezone?: string;
    recurrenceRule?: RecurrenceRule;
    rawNaturalText?: string | null;
  }) => api.post<Reminder>('/reminders', input),
  /** Natural-language parse, e.g. "call Ramji tomorrow at 10". */
  parse: (text: string, timezone?: string) =>
    api.post<ParsedReminder>('/reminders/parse', { text, ...(timezone ? { timezone } : {}) }),
  update: (id: string, input: Partial<Reminder>) => api.put<Reminder>(`/reminders/${id}`, input),
  complete: (id: string) => api.patch<Reminder>(`/reminders/${id}/complete`),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/reminders/${id}`),
};

export const calls = {
  list: () => api.get<Call[]>('/calls'),
  get: (id: string) => api.get<Call>(`/calls/${id}`),
  transcript: (id: string) => api.get<Record<string, unknown>>(`/calls/${id}/transcript`),
  summary: (id: string) => api.get<Record<string, unknown>>(`/calls/${id}/summary`),
  summarize: (id: string) => api.post<Record<string, unknown>>(`/calls/${id}/summarize`),
  /** Runs the AI call assistant against a typed utterance — no telephony needed. */
  simulate: (input: {
    callerNumber: string;
    utterance: string;
    receiverNumber?: string;
    durationSeconds?: number;
  }) => api.post<Call>('/calls/simulate', input),
  contacts: () => api.get<Contact[]>('/calls/contacts'),
  createContact: (input: {
    name: string;
    phoneNumber: string;
    notes?: string;
    vipRouting?: Contact['vipRouting'];
  }) => api.post<Contact>('/calls/contacts', input),
  deleteContact: (id: string) => api.del<{ deleted: boolean }>(`/calls/contacts/${id}`),
};

export const callSettings = {
  get: () => api.get<Record<string, unknown>>('/call-settings'),
  update: (input: Record<string, unknown>) => api.put<Record<string, unknown>>('/call-settings', input),
  addFaq: (input: { question: string; answer: string }) =>
    api.post<Record<string, unknown>>('/call-settings/faqs', input),
  deleteFaq: (id: string) => api.del<{ deleted: boolean }>(`/call-settings/faqs/${id}`),
};

export const documents = {
  list: () => api.get<DocumentItem[]>('/documents'),
  get: (id: string) => api.get<DocumentItem>(`/documents/${id}`),
  status: (id: string) => api.get<{ status: string }>(`/documents/${id}/status`),
  analyze: (id: string) => api.post<Record<string, unknown>>(`/documents/${id}/analyze`),
  summary: (id: string) => api.get<Record<string, unknown>>(`/documents/${id}/summary`),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/documents/${id}`),
  upload: (form: FormData) => api.upload<DocumentItem>('/documents/upload', form),
};

export const documentChats = {
  list: () => api.get<Record<string, unknown>[]>('/document-chats'),
  create: (input: { documentId: string; title?: string }) =>
    api.post<Record<string, unknown>>('/document-chats', input),
  get: (id: string) => api.get<Record<string, unknown>>(`/document-chats/${id}`),
  ask: (id: string, question: string) =>
    api.post<Record<string, unknown>>(`/document-chats/${id}/messages`, { question }),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/document-chats/${id}`),
};

export const ocr = {
  list: () => api.get<Record<string, unknown>[]>('/ocr'),
  get: (id: string) => api.get<Record<string, unknown>>(`/ocr/${id}`),
  upload: (form: FormData) => api.upload<Record<string, unknown>>('/ocr/upload', form),
  reprocess: (id: string) => api.post<Record<string, unknown>>(`/ocr/${id}/reprocess`),
  remove: (id: string) => api.del<{ deleted: boolean }>(`/ocr/${id}`),
};

export const calendar = {
  events: () => api.get<Record<string, unknown>[]>('/calendar/events'),
  createEvent: (input: Record<string, unknown>) => api.post<Record<string, unknown>>('/calendar/events', input),
  updateEvent: (id: string, input: Record<string, unknown>) =>
    api.put<Record<string, unknown>>(`/calendar/events/${id}`, input),
  deleteEvent: (id: string) => api.del<{ deleted: boolean }>(`/calendar/events/${id}`),
  connections: () => api.get<Record<string, unknown>[]>('/calendar/connections'),
  sync: () => api.post<Record<string, unknown>>('/calendar/sync'),
};

export const notifications = {
  list: () => api.get<NotificationItem[]>('/notifications'),
  markRead: (id: string) => api.patch<NotificationItem>(`/notifications/${id}/read`),
  preferences: () => api.get<Record<string, unknown>>('/notifications/preferences'),
  updatePreferences: (input: Record<string, unknown>) =>
    api.put<Record<string, unknown>>('/notifications/preferences', input),
};

export const subscriptions = {
  plans: () => api.get<Record<string, unknown>[]>('/subscriptions/plans'),
  current: () => api.get<Subscription>('/subscriptions/current'),
  changePlan: (planId: string) => api.post<Subscription>('/subscriptions/change-plan', { planId }),
};

export const backend = {
  health,
  auth,
  users,
  reminders,
  calls,
  callSettings,
  documents,
  documentChats,
  ocr,
  calendar,
  notifications,
  subscriptions,
};
