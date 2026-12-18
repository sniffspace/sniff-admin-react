import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { FooterFields } from '@/modules/builder/FooterFields';
import { SiteContentSummary } from '@/modules/builder/SiteContentSummary';

it('keeps phone labels editable when the standard footer is switched off', () => {
  const change = vi.fn();
  const settings = { show_footer: false, tab_login:'Sign in', tab_profile:'Account', copyright:'Hidden copyright' };
  render(<><FooterFields value={settings} change={change} />
    <SiteContentSummary document={{ sections:[], footer_settings:settings }} part="footer" phone />
  </>);
  expect(screen.getByLabelText('Show standard footer')).not.toBeChecked();
  expect(screen.getByText('Sign in')).toBeVisible();
  expect(screen.queryByText('Account')).toBeNull();
  // The field keeps the words (a long text is edited in a text area); the preview beside it must not show them.
  expect(screen.queryByText('Hidden copyright', { ignore: 'textarea' })).toBeNull();
  const label = screen.getByLabelText('Profile when signed out');
  expect(label).toHaveAttribute('maxlength', '12');
  fireEvent.change(label, { target: { value:'Log in' } });
  expect(change).toHaveBeenCalledWith({ ...settings, tab_login:'Log in' });
});
