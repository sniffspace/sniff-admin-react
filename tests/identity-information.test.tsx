import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { IdentityAccessBar } from '@/modules/identity/IdentityAccessBar';

vi.mock('@/modules/identity/useIdentityAccess', () => ({ useIdentityAccess: () => ({ loading: false, revealed: false }) }));

it('reveals access information on hover, focus and tap, dismisses on Escape and keeps the access button separate', () => {
  render(<QueryClientProvider client={new QueryClient()}><IdentityAccessBar /></QueryClientProvider>);
  const button = screen.getByRole('button', { name: 'About real details' });
  expect(screen.queryByRole('tooltip')).toBeNull();
  fireEvent.mouseEnter(button);
  expect(screen.getByRole('tooltip')).toHaveTextContent('masked');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('tooltip')).toBeNull();
  fireEvent.focus(button);
  expect(screen.getByRole('tooltip')).toHaveTextContent('30 minutes');
  fireEvent.blur(button);
  fireEvent.click(button);
  expect(screen.getByRole('tooltip')).toBeVisible();
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(screen.getByRole('button', { name: 'Show real details' })).toBeVisible();
});
