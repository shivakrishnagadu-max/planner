/**
 * Admin view contracts. It covers accounts, payments and messages sent by Dayvune only: never what
 * people write in their planner (tasks, journal, health, mood, money, photos).
 */
import { z } from 'zod';
import type { AiPlanLimits } from './aiUsage';
import type { BillingPlanId, PaidPlanId } from './billing';
import type { SupportOrder, SupportRequest } from './support';

export const ADMIN_PAGE_SIZE = 25;
/** AI use from this share of the monthly limit counts as "near the limit". */
export const AI_NEAR_LIMIT = 0.8;

export const ADMIN_PLAN_FILTERS = ['all', 'paying', 'free', 'founding', 'base', 'ai_premium', 'expired'] as const;
export type AdminPlanFilter = (typeof ADMIN_PLAN_FILTERS)[number];
export const ADMIN_WHATSAPP_FILTERS = ['all', 'on', 'off'] as const;
export type AdminWhatsAppFilter = (typeof ADMIN_WHATSAPP_FILTERS)[number];

export const AdminUserSearch = z.object({
  /** Part of a name or email, or an exact Razorpay order or payment id. */
  q: z.string().trim().max(200).default(''),
  plan: z.enum(ADMIN_PLAN_FILTERS).default('all'),
  whatsapp: z.enum(ADMIN_WHATSAPP_FILTERS).default('all'),
  /** Only plans ending within this many days. */
  expiringDays: z.number().int().min(1).max(366).optional(),
  sort: z.enum(['newest', 'expiry']).default('newest'),
  page: z.number().int().min(1).max(10_000).default(1),
});
export type AdminUserSearch = z.input<typeof AdminUserSearch>;

/** on = connected, enabled and consented; paused = connected but switched off, STOP or consent withdrawn; none = not connected. */
export type AdminWhatsAppState = 'on' | 'paused' | 'none';

export interface AdminUser {
  id: string;
  displayName: string;
  email: string | null;
  createdAt: string;
  plan: BillingPlanId;
  /** False when a paid plan has ended. Always true for Free. */
  planActive: boolean;
  periodEnd: string | null;
  whatsapp: AdminWhatsAppState;
}

export interface AdminUserPage {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminOverview {
  users: { total: number; new7: number; new30: number };
  paying: { total: number; byPlan: Record<PaidPlanId, number> };
  expired: number;
  expiring: { in7: number; in30: number };
  /** Payments received (paise), by calendar month in India. Refunds are not recorded in Dayvune. */
  revenue: { thisMonth: number; lastMonth: number };
  whatsapp: { on: number; paused: number };
  ai: { requests: number; costPaise: number };
  support: { waiting: number; oldestWaitingAt: string | null };
  attention: number;
}

export interface AdminUserDetail extends AdminUser {
  timezone: string;
  periodStart: string | null;
  founding: boolean;
  orders: SupportOrder[];
  emails: { id: string; type: string; status: string; error: string | null; createdAt: string }[];
  ai: { requests: number; costPaise: number; limits: AiPlanLimits };
  whatsappDetail: { phoneHint: string | null; sendAt: string | null; deliveries: { date: string; status: string; error: string | null }[] };
  support: Pick<SupportRequest, 'id' | 'ref' | 'topic' | 'status' | 'lastMessageAt'>[];
  /** Who opened this page recently. */
  views: { by: string; at: string }[];
}

export type AdminIssueKind = 'paid_not_active' | 'email_failed' | 'whatsapp_failed' | 'ai_near_limit';
export interface AdminIssue {
  kind: AdminIssueKind;
  userId: string;
  userName: string;
  userEmail: string | null;
  detail: string;
  at: string | null;
}
