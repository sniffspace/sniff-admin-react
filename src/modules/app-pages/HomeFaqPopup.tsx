import { BuilderLoading } from '../builder/BuilderLoading';
import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http } from '@/lib/http';
import { Button, inputClassName } from '@/components/ui';
import { EditorPopover } from '../builder/EditorPopover';
import styles from '../builder/PageSeoPanel.module.css';

interface Faq {
  id: number;
  group: string;
  question: string;
  answer: string;
  enabled: boolean;
  token: string;
}
const source = '/pages/home/faqs';

/**
 * Finds what is wrong with a question before it is sent; the server refuses the same things.
 *
 * @param row - The question as it stands on the form.
 * @returns One message per field at fault; empty when the question can be saved.
 */
function faqProblems(row: Faq): { question?: string; answer?: string } {
  const check = (value: string, what: string) =>
    !value.trim() ? `Please enter the ${what}.` : /[<>]/.test(value) ? `Enter the ${what} without angle brackets.` : undefined;
  const question = check(row.question, 'question');
  const answer = check(row.answer, 'answer');
  return { ...(question ? { question } : {}), ...(answer ? { answer } : {}) };
}

/** Opens a homepage FAQ at its database record, including questions that have been hidden. */
export function HomeFaqPopup({
  initialId,
  close,
  refresh,
}: {
  initialId?: number;
  close: () => void;
  refresh: () => void;
}) {
  const cache = useQueryClient();
  const [chosen, setChosen] = useState(initialId);
  const [group, setGroup] = useState('home-guest');
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<Faq>();
  const [message, setMessage] = useState('');
  /* Each validation message stands under its own field, never the browser's own bubble (owner, 23 Dec 2026). */
  const [problems, setProblems] = useState<{ question?: string; answer?: string }>({});
  const fieldId = useId();
  const list = useQuery({
    queryKey: ['home-faqs', group, page],
    queryFn: ({ signal }) => http.get<{ rows: Faq[]; more: boolean }>(source, { params: { group, page }, signal }),
    enabled: !chosen,
  });
  const faq = useQuery({
    queryKey: ['home-faq', chosen],
    queryFn: ({ signal }) => http.get<Faq>(source + '/' + chosen, { signal }),
    enabled: Boolean(chosen),
  });
  const current = draft ?? faq.data;
  const save = useMutation({
    mutationFn: (row: Faq) =>
      http.put<Faq>(
        source + '/' + row.id,
        { question: row.question, answer: row.answer, enabled: row.enabled, token: row.token },
        { quiet: true },
      ),
    onSuccess: (row) => {
      cache.setQueryData(['home-faq', row.id], row);
      void cache.invalidateQueries({ queryKey: ['home-faqs'] });
      setDraft(undefined);
      setMessage('FAQ saved.');
      refresh();
    },
  });
  return (
    <EditorPopover open title={chosen ? 'Edit FAQ' : 'Homepage FAQs'} onClose={close} busy={save.isPending}>
      <div className={styles.panel}>
        {!chosen ? (
          <>
            <label className={styles.field}>
              Questions for
              <select
                value={group}
                onChange={(e) => {
                  setGroup(e.target.value);
                  setPage(1);
                }}
              >
                <option value="home-guest">Guests</option>
                <option value="home-host">Hosts</option>
              </select>
            </label>
            {list.isLoading && <BuilderLoading label="Loading questions…" collection />}
            {list.isError && <Button onClick={() => void list.refetch()}>Retry loading questions</Button>}
            {list.data?.rows.map((row) => (
              <Button
                key={row.id}
                onClick={() => {
                  setChosen(row.id);
                  setDraft(undefined);
                  setMessage('');
                }}
              >
                {row.question}
                {row.enabled ? '' : ' · Hidden'}
              </Button>
            ))}
            {list.data && !list.data.rows.length && <p>No questions in this group.</p>}
            {(page > 1 || list.data?.more) && (
              <div>
                <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <Button disabled={!list.data?.more} onClick={() => setPage(page + 1)}>
                  Next
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                setDraft(undefined);
                setChosen(undefined);
                setMessage('');
                setProblems({});
              }}
            >
              Back to questions
            </Button>
            {faq.isLoading && <BuilderLoading label="Loading question…" />}
            {faq.isError && <Button onClick={() => void faq.refetch()}>Retry loading question</Button>}
            {current && (
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (save.isPending) return;
                  const found = faqProblems(current);
                  setProblems(found);
                  if (found.question || found.answer) {
                    const form = event.currentTarget;
                    window.requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
                  } else save.mutate(current);
                }}
              >
                <fieldset disabled={save.isPending}>
                  <label className={styles.field}>
                    Question
                    <input
                      className={inputClassName}
                      required
                      maxLength={255}
                      aria-invalid={problems.question ? true : undefined}
                      aria-describedby={problems.question ? fieldId + '-question' : undefined}
                      value={current.question}
                      onChange={(e) => {
                        setDraft({ ...current, question: e.target.value });
                        setProblems((old) => ({ ...old, question: undefined }));
                      }}
                    />
                  </label>
                  {problems.question && (
                    <p id={fieldId + '-question'} className={styles.problem} role="alert">
                      {problems.question}
                    </p>
                  )}
                  <label className={styles.field}>
                    Answer
                    <textarea
                      className={inputClassName}
                      required
                      maxLength={10000}
                      rows={5}
                      aria-invalid={problems.answer ? true : undefined}
                      aria-describedby={problems.answer ? fieldId + '-answer' : undefined}
                      value={current.answer}
                      onChange={(e) => {
                        setDraft({ ...current, answer: e.target.value });
                        setProblems((old) => ({ ...old, answer: undefined }));
                      }}
                    />
                  </label>
                  {problems.answer && (
                    <p id={fieldId + '-answer'} className={styles.problem} role="alert">
                      {problems.answer}
                    </p>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={current.enabled}
                      onChange={(e) => setDraft({ ...current, enabled: e.target.checked })}
                    />{' '}
                    Show this question
                  </label>
                </fieldset>
                <div className={styles.footer}>
                  <small>Saving updates the homepage FAQ immediately.</small>
                  <Button variant="primary" type="submit" loading={save.isPending}>
                    Save FAQ
                  </Button>
                </div>
              </form>
            )}
            {save.isError && <p role="alert">{save.error.message}</p>}
            {message && <p role="status">{message}</p>}
          </>
        )}
      </div>
    </EditorPopover>
  );
}
