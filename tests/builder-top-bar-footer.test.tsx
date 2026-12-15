import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { NoticeFields } from '@/modules/builder/MenuFields';
import { FooterFields } from '@/modules/builder/FooterFields';

it('turns the top bar off without clearing its words or link', () => {
  const original = { enabled:true, text:'Find out more', link_text:'more', url:'/about' };
  const change = vi.fn();
  render(<NoticeFields notice={original} onChange={change} />);
  fireEvent.click(screen.getByLabelText('Show top bar'));
  expect(change).toHaveBeenCalledWith({ ...original, enabled:false });
});

it('changes just one footer setting and leaves the defaults and support link alone', () => {
  const original = { copyright:'© {year}', show_store:true, support:{enabled:true,text:'Help',link_text:'Help',url:'/support'} };
  const change = vi.fn();
  render(<FooterFields value={original} change={change} />);
  fireEvent.change(screen.getByLabelText('Copyright text'),{target:{value:'© Dogs {year}'}});
  expect(change).toHaveBeenCalledWith({...original, copyright:'© Dogs {year}'});
  fireEvent.click(screen.getByLabelText('Show app downloads'));
  expect(change).toHaveBeenCalledWith({...original, show_store:false});
  expect(screen.getByLabelText('Show support note')).toBeChecked();
});
