import { describe, expect, it } from 'vitest';
import { SUPPORT_MESSAGE_MAX, SupportMessageInput, SupportRequestInput, isPaymentTopic, isSupportTopic } from './support';

describe('support contracts', () => {
  const ok = { topic: 'bug', subject: 'Calendar is blank', message: 'It shows nothing on Monday.' };

  it('trims and accepts a normal request', () => {
    expect(SupportRequestInput.parse({ ...ok, subject: '  Calendar is blank  ' })).toEqual(ok);
  });

  it('rejects unknown topics, blank text and very long messages', () => {
    expect(SupportRequestInput.safeParse({ ...ok, topic: 'hack' }).success).toBe(false);
    expect(SupportRequestInput.safeParse({ ...ok, subject: '  a ' }).success).toBe(false);
    expect(SupportMessageInput.safeParse({ message: '  \n ' }).success).toBe(false);
    expect(SupportMessageInput.safeParse({ message: 'x'.repeat(SUPPORT_MESSAGE_MAX + 1) }).success).toBe(false);
  });

  it('recognises topics, and which ones need orders', () => {
    expect(isSupportTopic('refund')).toBe(true);
    expect(isSupportTopic('toString')).toBe(false);
    expect(isPaymentTopic('refund')).toBe(true);
    expect(isPaymentTopic('bug')).toBe(false);
  });
});
