import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import UpgradePage from '@/features/upgrade/UpgradePage';
import { NAV, UPGRADE_NAV } from '@/app/nav';

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn().mockResolvedValue({
      entitlement: { plan: 'free', status: 'active', periodStart: null, periodEnd: null, founding: false, active: true },
      checkoutConfigured: true,
      foundingAvailable: true,
    }),
  },
}));

describe('Upgrade tab', () => {
  it('is a signed-in navigation item alongside the main sections', () => {
    expect(UPGRADE_NAV).toMatchObject({ to: '/upgrade', label: 'Upgrade' });
    expect(NAV.map((n) => n.to)).toEqual(['/today', '/plan', '/focus', '/track', '/money', '/journal']);
  });

  it('shows the plan options with checkout buttons', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <UpgradePage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Upgrade' })).toBeInTheDocument();
    expect(await screen.findByText(/Founding — ₹99\/year/)).toBeInTheDocument();
    expect(screen.getByText(/AI Premium — ₹499\/year/)).toBeInTheDocument();
    expect(screen.getByText(/Current plan: Free/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Upgrade' })).toHaveLength(2);
  });
});
