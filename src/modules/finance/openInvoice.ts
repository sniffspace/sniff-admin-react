import type { Id } from '@/types';
import { toast } from '@/hooks/useToast';
import { messageOf, saveFile } from '@/lib/http';
import { financeApi } from './api';

/** Opens a saved invoice PDF in a new tab (it is fetched with the admin's sign-in, then shown). */
export async function openInvoice(hostId: Id, month: number, year: number) {
  try {
    const { blob, filename } = await financeApi.invoice(hostId, month, year);
    const href = URL.createObjectURL(blob);
    /* 'noopener' would make window.open answer null even when the tab opens; the opener is cut by hand instead. */
    const opened = window.open(href, '_blank');
    if (opened) opened.opener = null;
    else saveFile(blob, filename); // a blocked pop-up still gets the file
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  } catch (error) {
    toast.error('The invoice did not open', messageOf(error));
  }
}
