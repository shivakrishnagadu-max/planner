import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, api } from '@/lib/api';
import { ScanReceiptDialog } from '@/features/money/ScanReceiptDialog';

const consent = { granted: true };
vi.mock('@/hooks/useMe', async (real) => ({
  ...(await real<typeof import('@/hooks/useMe')>()),
  useMe: () => ({ data: { profile: { timezone: 'Asia/Kolkata' }, preferences: { currency: 'INR' }, consents: [{ purpose: 'receipt_scan', granted: consent.granted }] } }),
}));

const receipt = { amount: 686, merchant: 'Green Basket Stores', date: '2026-01-05', paymentMethod: 'upi', otherCurrency: null, tags: null, duplicate: false };
const onClose = vi.fn();
const onAddByHand = vi.fn();
const show = (shared: Blob | null = null) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ScanReceiptDialog open shared={shared} onClose={onClose} onAddByHand={onAddByHand} />
    </QueryClientProvider>,
  );
const picture = new File(['x'], 'r.png', { type: 'image/png' });
const pick = () => fireEvent.change(screen.getByLabelText('Receipt picture'), { target: { files: [picture] } });

describe('ScanReceiptDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    consent.granted = true;
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(api, 'get').mockImplementation(async (path: string) => (path.includes('ai-usage') ? { scans: { used: 1, limit: 5, left: 4 } } : []) as never);
    vi.spyOn(api, 'upload').mockResolvedValue(receipt as never);
    vi.spyOn(api, 'post').mockResolvedValue({} as never);
    vi.spyOn(api, 'put').mockResolvedValue([] as never);
  });
  afterEach(cleanup);

  it('fills the form and saves only after Save is tapped', async () => {
    show();
    expect(await screen.findByText(/4 receipt scans left/)).toBeInTheDocument();
    pick();
    expect(await screen.findByLabelText('Amount (INR)')).toHaveValue('686.00');
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith('/money/expenses', expect.objectContaining({ amount: 686, description: 'Green Basket Stores', paymentMethod: 'upi', spentAt: '2026-01-05T06:30:00.000Z' }));
  });

  it('blocks Save until an unclear total is typed in', async () => {
    vi.mocked(api.upload).mockResolvedValue({ ...receipt, amount: null } as never);
    show(picture);
    expect(await screen.findByText('I couldn’t read the total')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Amount (INR)'), { target: { value: '280' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('asks before the first picture is sent', async () => {
    consent.granted = false;
    show(picture);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(api.upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Allow and read' }));
    await screen.findByText('Here’s what I read');
    expect(api.put).toHaveBeenCalledWith('/me/consents', { consents: { receipt_scan: true }, source: 'settings' });
  });

  it('opens the normal form when no scans are left', async () => {
    vi.mocked(api.upload).mockRejectedValue(new ApiError(429, 'SCAN_LIMIT', 'none left'));
    show(picture);
    await waitFor(() => expect(onAddByHand).toHaveBeenCalled());
  });

  it('tries the same picture again after a problem on our side', async () => {
    vi.mocked(api.upload).mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', 'Not right now.'));
    show(picture);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Here’s what I read')).toBeInTheDocument();
  });

  it('offers another photo when the picture is not a receipt', async () => {
    vi.mocked(api.upload).mockRejectedValue(new ApiError(422, 'NOT_A_RECEIPT', 'That does not look like a receipt.'));
    show(picture);
    fireEvent.click(await screen.findByRole('button', { name: 'Try another photo' }));
    expect(screen.getByText('Choose a picture')).toBeInTheDocument();
  });
});
