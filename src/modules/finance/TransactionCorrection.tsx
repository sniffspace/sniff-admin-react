import { formatLedgerDescription } from '@/lib/format';
import { useEffect, useRef, useState } from 'react';
import { useMutation,useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/common/Modal';
import { Button,Field,inputClassName,textareaClassName } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { fieldOf, messageOf } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import { financeApi } from './api';
import type { LedgerRow } from './api';
import styles from '../bookings/RefundBooking.module.css';

type Problems = { amount?: string; description?: string; reason?: string };

/**
 * Finds every problem in a correction before it is sent.
 *
 * @param mode - Whether the entry is being edited or reversed.
 * @param amount - The corrected amount as typed, in dollars.
 * @param description - The corrected description as typed.
 * @param reason - The reason as typed.
 * @returns One message per field at fault; empty when the correction can be sent.
 */
function problemsOf(mode: 'edit' | 'reverse', amount: string, description: string, reason: string): Problems {
  const problems: Problems = {};
  if (mode === 'edit') {
    if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(amount)) problems.amount = 'Enter the amount in dollars, like 25.00.';
    else if (Number(amount) <= 0) problems.amount = 'Enter an amount of at least $0.01.';
    if (!description.trim()) problems.description = 'Please enter a description.';
    else if (/[<>]/.test(description)) problems.description = 'Enter a description without angle brackets.';
  }
  if (!reason.trim()) problems.reason = 'Please enter a reason.';
  else if (/[<>]/.test(reason)) problems.reason = 'Enter a reason without angle brackets.';
  return problems;
}

/** Reviews and records an audit-preserving correction to an unpaid entry. */
export function TransactionCorrection({row,mode,close}:{row:LedgerRow;mode:'edit'|'reverse';close:()=>void}) {
  const [amount,setAmount]=useState((row.amount_cents/100).toFixed(2));
  const [description,setDescription]=useState(row.description.replace(/^Correction of transaction #\d+\. /,''));
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  /* Each validation message stands under its own field, every problem at once, never the browser's own bubble
     (owner, 23 Dec 2026). */
  const [errors,setErrors]=useState<Problems>({});
  const [problemTick,setProblemTick]=useState(0);
  const formRef=useRef<HTMLFormElement>(null);
  /* After a refused save the first field with a message takes the focus. */
  useEffect(()=>{ if (problemTick) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); },[problemTick]);
  const lock=useRef(false);
  const cache=useQueryClient();
  const save=useMutation({mutationFn:()=>financeApi.correct(row.id,{mode,reason:reason.trim(),...(mode==='edit'?{amount_cents:Math.round(Number(amount)*100),description:description.trim()}:{})})});
  /** Removes a field's message once the admin changes that field. */
  const clear=(key:keyof Problems)=>setErrors(prev=>({...prev,[key]:undefined}));
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if (lock.current) return;
    const problems=problemsOf(mode,amount,description,reason);
    setErrors(problems);
    if (Object.keys(problems).length) { setProblemTick(tick=>tick+1); return; }
    lock.current=true; setError('');
    try { await save.mutateAsync();
      toast.success(mode==='edit'?'Transaction corrected':'Transaction reversed');
      await Promise.all([['finance'],['bookings'],['dashboard']].map(queryKey=>cache.invalidateQueries({queryKey}))); close();
    } catch(err){
      /* A refusal that names one of the fields stands under it; any other is shown in the popup. */
      const field=fieldOf(err);
      const key=field==='amount_cents'?'amount':field==='description'||field==='reason'?field:null;
      if (key) { setErrors({[key]:messageOf(err)}); setProblemTick(tick=>tick+1); } else setError(messageOf(err));
    } finally{lock.current=false;}
  };
  return <Modal open busy={save.isPending} onClose={close} title={mode==='edit'?'Edit transaction':'Reverse transaction'}>
    <form ref={formRef} noValidate className={styles.form} onSubmit={submit}><div className={styles.reviewRow}><strong>Original {row.type} · {formatMoney(row.amount_cents)}</strong><p>{formatLedgerDescription(row.description)}</p></div>
    <p>{mode==='edit' ? 'Save posts a reversal and a corrected entry.' : 'Confirm posts an equal and opposite entry.'}</p>
    {mode==='edit' && <><Field required label="Corrected amount ($)" error={errors.amount}>{({id,describedBy,invalid})=><input required className={inputClassName} id={id} aria-describedby={describedBy} aria-invalid={invalid||undefined} value={amount} maxLength={12} inputMode="decimal" onChange={e=>{setAmount(e.target.value);clear('amount');}} />}</Field>
    <Field required label="Description" error={errors.description}>{({id,describedBy,invalid})=><input required className={inputClassName} id={id} aria-describedby={describedBy} aria-invalid={invalid||undefined} value={description} maxLength={255} onChange={e=>{setDescription(e.target.value);clear('description');}} />}</Field></>}
    <Field required label="Reason" error={errors.reason}>{({id,describedBy,invalid})=><textarea required className={textareaClassName} id={id} aria-describedby={describedBy} aria-invalid={invalid||undefined} value={reason} maxLength={255} rows={2} onChange={e=>{setReason(e.target.value);clear('reason');}} />}</Field>
    {error && <p role="alert">{error}</p>}<div className={styles.footer}><Button onClick={close} disabled={save.isPending}>Close</Button><Button type="submit" variant={mode==='edit'?'primary':'danger'} loading={save.isPending}>{mode==='edit'?'Save correction':'Confirm reversal'}</Button></div></form>
  </Modal>;
}
