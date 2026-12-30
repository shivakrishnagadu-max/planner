import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AiUsageCard } from '@/features/settings/AiUsageCard';

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn().mockResolvedValue({
      plan: 'base', monthStart: '2026-12-01T00:00:00.000Z', resetAt: '2027-01-01T00:00:00.000Z',
      requests: 42, promptTokens: 1000, completionTokens: 500, totalTokens: 1500,
      estimatedCostPaise: 1080, estimatedCostRupees: 10.8,
      limits: { monthlyRequests: 100, monthlyCostPaise: 2500 },
      remainingRequests: 58, remainingCostPaise: 1420, limitReached: false,
      events: [{ id: 'e1', feature: 'assistant', status: 'success', createdAt: '2026-12-27T10:00:00.000Z' }],
    }),
  },
}));

describe('AiUsageCard', () => {
  it('shows summary, list collapsed until AI requests clicked', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiUsageCard />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/42 of 100 AI requests/)).toBeInTheDocument();
    expect(screen.getByText(/58 remaining/)).toBeInTheDocument();
    expect(screen.queryByText(/This month's AI requests/)).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: /42 of 100 AI requests/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/This month's AI requests/)).toBeInTheDocument();
    expect(screen.getByText('Assistant')).toBeInTheDocument();
    expect(screen.queryByText(/tokens/)).not.toBeInTheDocument();
  });
});
