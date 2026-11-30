import { formatLedgerDescription } from '@/lib/format';
import { useRef, useState } from 'react';
import { useMutation,useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/common/Modal';
import { Button,Field,inputClassName,textareaClassName } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { messageOf } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import { financeApi } from './api';
import type { LedgerRow } from './api';
import styles from '../bookings/RefundBooking.module.css';

/** Reviews and records an audit-preserving correction to an unpaid entry. */
export function TransactionCorrection({row,mode,close}:{row:LedgerRow;mode:'edit'|'reverse';close:()=>void}) {
  const [amount,setAmount]=useState((row.amount_cents/100).toFixed(2));
  const [description,setDescription]=useState(row.description.replace(/^Correction of transaction #\d+\. /,''));
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  const lock=useRef(false);
  const cache=useQueryClient();
  const save=useMutation({mutationFn:()=>financeApi.correct(row.id,{mode,reason:reason.trim(),...(mode==='edit'?{amount_cents:Math.round(Number(amount)*100),description:description.trim()}:{})})});
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if (lock.current) return;
    if (!reason.trim() || /[<>]/.test(reason) || (mode==='edit' && (!/^\d{1,9}(?:\.\d{1,2})?$/.test(amount) || Number(amount)<=0 || !description.trim() || /[<>]/.test(description)))) { setError('Check the amount, description and reason.'); return; }
    lock.current=true;
    try { await save.mutateAsync();
      toast.success(mode==='edit'?'Transaction corrected':'Transaction reversed');
      await Promise.all([['finance'],['bookings'],['dashboard']].map(queryKey=>cache.invalidateQueries({queryKey}))); close();
    } catch(err){setError(messageOf(err));} finally{lock.current=false;}
  };
  return <Modal open busy={save.isPending} onClose={close} title={mode==='edit'?'Edit transaction':'Reverse transaction'}>
    <form className={styles.form} onSubmit={submit}><div className={styles.reviewRow}><strong>Original {row.type} · {formatMoney(row.amount_cents)}</strong><p>{formatLedgerDescription(row.description)}</p></div>
    <p>{mode==='edit' ? 'Save posts a reversal and a corrected entry.' : 'Confirm posts an equal and opposite entry.'}</p>
    {mode==='edit' && <><Field required label="Corrected amount ($)">{({id})=><input className={inputClassName} id={id} value={amount} maxLength={12} inputMode="decimal" onChange={e=>setAmount(e.target.value)} />}</Field>
    <Field required label="Description">{({id})=><input className={inputClassName} id={id} value={description} maxLength={255} onChange={e=>setDescription(e.target.value)} />}</Field></>}
    <Field required label="Reason">{({id})=><textarea required className={textareaClassName} id={id} value={reason} maxLength={255} rows={2} onChange={e=>setReason(e.target.value)} />}</Field>
    {error && <p role="alert">{error}</p>}<div className={styles.footer}><Button onClick={close} disabled={save.isPending}>Close</Button><Button type="submit" variant={mode==='edit'?'primary':'danger'} loading={save.isPending}>{mode==='edit'?'Save correction':'Confirm reversal'}</Button></div></form>
  </Modal>;
}
