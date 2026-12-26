/**
 * Help & support: a private conversation between a signed-in user and the Dayvune team.
 * Shared by the API (validation) and the web app (forms, labels).
 */
import { z } from 'zod';

export const SUPPORT_EMAIL = 'dayvunecontact@gmail.com';

export const SUPPORT_TOPICS = {
  billing: { label: 'Payment or plan', hint: 'Tell us what you paid for and roughly when. We can look up your Dayvune orders, so you don’t need the payment ID.' },
  refund: { label: 'Refund request', hint: 'Tell us which payment you would like refunded, and why if you want to. We can look up your Dayvune orders.' },
  bug: { label: 'Something isn’t working', hint: 'What did you do, what did you expect, and what happened instead?' },
  account: { label: 'Account or privacy', hint: 'Tell us what you need help with on your account or data.' },
  idea: { label: 'Idea or feedback', hint: 'What would make your day easier?' },
  other: { label: 'Something else', hint: 'Tell us what’s on your mind.' },
} as const;

export type SupportTopic = keyof typeof SUPPORT_TOPICS;
export const SUPPORT_TOPIC_IDS = Object.keys(SUPPORT_TOPICS) as [SupportTopic, ...SupportTopic[]];
export const isSupportTopic = (v: unknown): v is SupportTopic => SUPPORT_TOPIC_IDS.includes(v as SupportTopic);

/** Topics where the team needs to see the person's orders. */
export const isPaymentTopic = (t: SupportTopic) => t === 'billing' || t === 'refund';

/** waiting = the team owes a reply; answered = the user has one; closed = done (a new message reopens it). */
export const SUPPORT_STATUSES = ['waiting', 'answered', 'closed'] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const SUPPORT_MESSAGE_MAX = 4000;
const message = z.string().trim().min(1, 'Please write a message').max(SUPPORT_MESSAGE_MAX, `Please keep it under ${SUPPORT_MESSAGE_MAX} characters`);

export const SupportRequestInput = z.object({
  topic: z.enum(SUPPORT_TOPIC_IDS, 'Please choose a topic'),
  subject: z.string().trim().min(3, 'Please add a short subject').max(120, 'Please keep the subject under 120 characters'),
  message,
});
export type SupportRequestInput = z.infer<typeof SupportRequestInput>;

export const SupportMessageInput = z.object({ message });
export type SupportMessageInput = z.infer<typeof SupportMessageInput>;

export interface SupportRequest {
  id: string;
  /** Short number people can quote, e.g. 1001. */
  ref: number;
  topic: SupportTopic;
  subject: string;
  status: SupportStatus;
  /** The team has replied since the user last opened the conversation. */
  unread: boolean;
  lastMessageAt: string;
  createdAt: string;
}

export interface SupportMessage {
  id: string;
  sender: 'user' | 'team';
  body: string;
  createdAt: string;
}

export interface SupportThread extends SupportRequest {
  messages: SupportMessage[];
}

/** What the team sees: the request plus who sent it. */
export interface TeamSupportRequest extends SupportRequest {
  userName: string;
  userEmail: string | null;
}

export interface SupportOrder {
  plan: string;
  amountPaise: number;
  status: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface TeamSupportThread extends TeamSupportRequest {
  messages: SupportMessage[];
  /** Only filled in for payment and refund topics. */
  orders: SupportOrder[];
}
