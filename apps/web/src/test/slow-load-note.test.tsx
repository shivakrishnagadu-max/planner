import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { SlowLoadNote } from '@/features/today/SlowLoadNote';

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe('SlowLoadNote', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('stays quiet on a quick load', () => {
    const { rerender } = render(<SlowLoadNote loading />);
    wait(1_900);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    rerender(<SlowLoadNote loading={false} />);
    wait(10_000);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('speaks up when it is slow, and goes away once loaded', () => {
    const { rerender } = render(<SlowLoadNote loading />);
    wait(2_000);
    expect(screen.getByRole('status')).toHaveTextContent('Getting your day ready…');
    wait(6_000);
    expect(screen.getByRole('status')).toHaveTextContent('Still getting your day ready');
    rerender(<SlowLoadNote loading={false} />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
