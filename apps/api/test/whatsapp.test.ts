import { createHmac } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

// Importing the module registers routes and runs config assertions.
process.env.AUTH_MODE = 'dev';
process.env.DEV_AUTH_SECRET = 'test-dev-secret-at-least-32-characters-long';
process.env.ASSISTANT_ACTION_SECRET = 'test-action-secret-at-least-32-characters';

let wa: typeof import('../src/modules/whatsapp');
beforeAll(async () => {
  wa = await import('../src/modules/whatsapp');
});

describe('whatsapp', () => {
  it('accepts only bodies signed with the app secret', () => {
    const sig = `sha256=${createHmac('sha256', 's3cret').update('{"a":1}').digest('hex')}`;
    expect(wa.verifyMetaSignature('s3cret', '{"a":1}', sig)).toBe(true);
    expect(wa.verifyMetaSignature('s3cret', '{"a":2}', sig)).toBe(false);
    expect(wa.verifyMetaSignature('other', '{"a":1}', sig)).toBe(false);
    expect(wa.verifyMetaSignature('s3cret', '{"a":1}', '')).toBe(false);
  });

  it('is due from the local send time for two hours', () => {
    const at = (iso: string) => wa.isDue(new Date(iso), 'Asia/Kolkata', '07:00');
    expect(at('2026-03-04T01:29:59Z')).toBe(false); // 06:59
    expect(at('2026-03-04T01:30:00Z')).toBe(true); // 07:00
    expect(at('2026-03-04T03:29:00Z')).toBe(true); // 08:59
    expect(at('2026-03-04T03:30:00Z')).toBe(false); // 09:00
  });

  it('understands codes, STOP and START, and ignores ordinary chat', () => {
    expect(wa.parseCommand('Hi Dayvune! Please send me my good morning message. dayvune-abcd2345')).toEqual({ kind: 'link', code: 'ABCD2345' });
    expect(wa.parseCommand(' Stop. ')).toEqual({ kind: 'stop' });
    expect(wa.parseCommand('START')).toEqual({ kind: 'start' });
    expect(wa.parseCommand("don't stop the music")).toBeNull();
  });

  it('ignores events for other numbers and malformed bodies', () => {
    const event = (id: string) => ({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: id } } }] }] });
    expect(wa.webhookValues(event('1'), '1')).toHaveLength(1);
    expect(wa.webhookValues(event('2'), '1')).toHaveLength(0);
    expect(wa.webhookValues(null, '1')).toHaveLength(0);
  });
});
