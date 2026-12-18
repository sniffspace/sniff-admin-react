import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, CircleAlert, CircleCheck, Info, ChevronDown, ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ContentSkeleton, ErrorState, PageSkeleton } from '@/components/common/States';
import { Timestamp } from '@/components/common/Timestamp';
import { knownStatus } from '@/lib/format';
import { toast } from '@/hooks/useToast';

import { logApi, logKeys } from './api';
import type { LogCall, LogCompareRow, LogFact, LogSection, LogValueGroup, LogValueRow } from './api';
import { AboutCell } from './AboutCell';
import styles from './Logs.module.css';

/**
 * Copies only the server's restricted diagnostic report.
 *
 * @param text - Report without free text, identities or payloads.
 * @returns A promise that resolves once the result has been announced.
 */
async function copyDiagnostic(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Diagnostic copied', 'The report excludes personal details and request values.');
  } catch {
    toast.error('Could not copy', 'Allow clipboard access in your browser and try again.');
  }
}

/**
 * Offers a specific investigation step without treating an HTTP response as proof of a write.
 *
 * @param call - The outcome already interpreted by the service.
 * @returns Guidance for a recorded failure or an incomplete result.
 */
function nextCheck(call?: LogCall | null) {
  if (!call || call.tone === 'success') return '';
  if (call.tone === 'neutral') return 'Check the affected record to confirm the outcome.';
  switch (Number.parseInt(call.status, 10)) {
    case 400:
    case 422: return 'Check the submitted fields against the response in Technical details.';
    case 401: return 'Check whether the person was signed in when this happened.';
    case 403: return 'Check the person’s role and their access to this record.';
    case 404: return 'Check that the record still exists and the link points to it.';
    case 409: return 'Compare the current record with the submitted change before trying again.';
    case 429: return 'Check for repeated requests around this time.';
    default: return 'Check the affected record and nearby entries before repeating the action.';
  }
}

/**
 * Keeps the original database key available alongside a readable label.
 *
 * @param name - A screened field name from the server.
 * @returns The label for a comparison or an input field.
 */
function FieldName({ name }: { name: string }) {
  const label = name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\bid\b/gi, 'ID');
  return label === name ? <span>{name}</span> : (
    <span className={styles.fieldName}>{label.charAt(0).toUpperCase() + label.slice(1)}<code>{name}</code></span>
  );
}

/** Shows the screened copy as formatted JSON or text. */
function Stored({ text, json, empty }: { text: string; json: boolean; empty?: string }) {
  if (!text) return <p className="text-muted">{empty || 'Nothing was recorded.'}</p>;
  if (!json) return <p className={styles.stored}>{text}</p>;
  try {
    return <pre className={styles.code}>{JSON.stringify(JSON.parse(text), null, 2)}</pre>;
  } catch {
    /* A partial copy can end in the middle of a JSON value. */
    return <p className={styles.stored}>{text}</p>;
  }
}

/** One stored value: the words Node gave it, or what it says about an empty or hidden one. */
function Value({ value, state }: { value: string; state: string }) {
  if (state === 'empty') return <span className={styles.valueQuiet}>{value || 'Empty'}</span>;
  if (state === 'absent') return <span className={styles.valueQuiet}>Not recorded</span>;
  if (state === 'hidden') return <span className={styles.valueQuiet}>{value}</span>;
  return <span className={styles.value}>{value}</span>;
}

/** Labelled facts, in as many columns as fit. */
function Facts({ facts }: { facts: LogFact[] }) {
  if (!facts.length) return null;
  return (
    <dl className={styles.facts}>
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd>
            {fact.tone ? <Badge tone={fact.tone}>{fact.value}</Badge> : fact.code ? <code className={styles.inlineCode}>{fact.value}</code> : fact.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The named values of one stored copy, one per line. */
function Values({ group }: { group: LogValueGroup }) {
  return (
    <section className={styles.group} aria-label={group.title}>
      <h3 className={styles.groupTitle}>
        {group.title}
        {group.rows.length ? <span className={styles.count}>{group.rows.length}</span> : null}
      </h3>
      {group.rows.length ? (
        <dl className={styles.values}>
          {group.rows.map((row: LogValueRow, index) => (
            <div key={row.name + index}>
              <dt><FieldName name={row.name} /></dt>
              <dd><Value value={row.value} state={row.state} /></dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-muted">{group.empty || 'Nothing was recorded.'}</p>
      )}
      {group.cut ? <p className={styles.cut}>Only the first {group.rows.length} values are laid out. See the screened copy below for more context.</p> : null}
    </section>
  );
}

/** A before-and-after comparison, changed values first and marked. */
function Compare({ rows, empty }: { rows: LogCompareRow[]; empty?: string }) {
  if (!rows.length) return <p className="text-muted">{empty || 'Nothing was recorded.'}</p>;
  return (
    <div className={styles.compareWrap}>
      <table className={styles.compare} aria-label="Before and after values">
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Before</th>
            <th scope="col">After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} data-changed={row.changed ? 'true' : undefined}>
              <th scope="row">
                <FieldName name={row.name} />
                {row.changed ? <span className={styles.changedMark}>Changed</span> : null}
              </th>
              <td data-column="Before"><Value value={row.before} state={row.before_state} /></td>
              <td data-column="After"><Value value={row.after} state={row.after_state} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Renders a server section with a local display toggle for the supplied comparison rows.
 *
 * @param props - One authorised event section.
 * @returns The section with its facts, groups and comparison, if supplied.
 */
function Section({ section }: { section: LogSection }) {
  const [changesOnly, setChangesOnly] = useState(false);
  const rows = section.compare;
  const description = rows && section.changed_count !== undefined
    ? `${section.description} ${section.changed_count} of ${rows.length} changed.`
    : section.description;
  const canToggle = rows && rows.some(row => row.changed) && rows.some(row => !row.changed);
  return (
    <div id={'log-' + section.key} className={styles.destination} tabIndex={-1}>
      <Card title={section.title} description={description} actions={canToggle ? (
        <Button size="sm" variant={changesOnly ? 'primary' : 'secondary'} aria-pressed={changesOnly}
          onClick={() => setChangesOnly(current => !current)}>Changes only</Button>
      ) : undefined}>
        <div className={styles.sectionBody}>
          <Facts facts={section.facts} />
          {section.groups.map(group => <Values key={group.title} group={group} />)}
          {section.cut && <p className={styles.cut}>Partial comparison. Showing {rows?.length} fields, with changes first.</p>}
          {rows && <Compare rows={changesOnly ? rows.filter(row => row.changed) : rows} empty={section.empty} />}
          {!rows && !section.facts.length && !section.groups.length && <p className="text-muted">No details were recorded.</p>}
        </div>
      </Card>
    </div>
  );
}

/**
 * One log entry laid out for somebody investigating it: what happened and to what, then what was
 * sent, what came back, where it came from and what changed - and, last, every stored copy
 * after server-side screening. The API provides the interpretation.
 *
 * @returns {JSX.Element} The entry, or the reason it cannot be shown.
 */
export default function LogDetailPage() {
  const { id: raw } = useParams();
  const location = useLocation();
  const returnQuery = location.state?.logQuery;
  const back = '/system/logs' + (typeof returnQuery === 'string' && returnQuery.startsWith('?') ? returnQuery : '');
  const id = Number(raw);
  const valid = /^\d+$/.test(raw ?? '') && Number.isSafeInteger(id) && id > 0 && id <= 2147483647;
  const [params, setParams] = useSearchParams();
  /* An address typed or shared by hand can carry anything; a section the server would refuse is read as the first. */
  const asked = Number(params.get('part'));
  const part = Number.isInteger(asked) && asked >= 1 && asked <= 65536 ? asked : 1;
  useEffect(() => {
    document.title = `Log entry #${raw} · SniffSpace Admin`;
  }, [raw]);

  const record = useQuery({
    queryKey: logKeys.one(id, part),
    queryFn: ({ signal }) => logApi.one(id, signal, part),
    enabled: valid,
  });

  if (!valid) return <ErrorState error={new Error('That log entry does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (record.isPending || !record.data) return (
    <div role="status" aria-busy="true" className={styles.entryLoading} data-skeleton="log-entry">
      <span className="visually-hidden">Opening the log entry…</span>
      <PageSkeleton />
      <Card><ContentSkeleton shape="records" /></Card>
    </div>
  );

  const entry = record.data;
  const unlocked = entry.identity_revealed === true;
  const call = unlocked ? entry.call : undefined;
  const status = call ? { label: call.outcome, tone: call.tone } : knownStatus(entry.status, 'Recorded');
  const sections = unlocked ? entry.sections ?? [] : [];
  const copies = unlocked ? entry.raw ?? [] : [];
  /* A long entry is read in sections and is not laid out: its stored text is shown as it is. */
  const asStored = unlocked && !sections.length && !copies.length;
  const who = entry.who;
  const report = entry.diagnosis?.report;
  const person = who.label || who.name || (who.id ? `User #${who.id}` : 'The system');
  const mainSections = sections.filter(section => ['changes', 'before', 'after'].includes(section.key));
  const comparison = mainSections.find(section => section.key === 'changes');
  const technical = sections.filter(section => !mainSections.includes(section));
  const heading = entry.title || entry.kind || 'Log entry';
  const message = call?.message && call.message.trim() !== heading.trim() ? call.message.trim() : '';
  const explanation = entry.diagnosis?.explanation?.trim();
  const summary = [heading.trim(), message, explanation].includes(entry.summary?.trim()) ? '' : entry.summary;
  const guidance = nextCheck(call);
  return (
    <>
      <PageHead
        title={heading}
        subtitle={`Entry #${entry.id}`}
        aside={<Badge tone={status.tone}>{status.label}</Badge>}
        crumbs={[{ label: 'System' }, { label: 'Activity logs', to: back }, { label: `#${entry.id}` }]}
        actions={
          <>
            {entry.neighbours?.older ? (
              <LinkButton to={entry.neighbours.older.href} variant="secondary" icon={<ChevronLeft size={16} aria-hidden="true" />}>Older entry</LinkButton>
            ) : null}
            {entry.neighbours?.newer ? (
              <LinkButton to={entry.neighbours.newer.href} variant="secondary" icon={<ChevronRight size={16} aria-hidden="true" />}>Newer entry</LinkButton>
            ) : null}
            <LinkButton to={back} icon={<ArrowLeft size={16} aria-hidden="true" />}>Back to the log</LinkButton>
          </>
        }
      />
      <IdentityAccessBar />
      {entry.text_page && (entry.text_page.next || entry.text_page.previous) ? (
        <nav className={styles.searched} aria-label="Log text sections">
          <span>{entry.text_page.label}</span>
          {entry.text_page.previous ? <Button variant="secondary" onClick={() => setParams({ part: String(entry.text_page.previous) })}>Previous section</Button> : null}
          {entry.text_page.next ? <Button variant="secondary" onClick={() => setParams({ part: String(entry.text_page.next) })}>Next section</Button> : null}
        </nav>
      ) : null}
      <div className={styles.layout}>
        <section className={styles.outcome} aria-label="Event summary" data-cue-clear>
          <div className={styles.diagnosis} data-tone={status.tone}>
            <div className={styles.resultTitle}>
              {status.tone === 'danger' ? <CircleAlert size={20} aria-hidden="true" /> :
                status.tone === 'success' ? <CircleCheck size={20} aria-hidden="true" /> : <Info size={20} aria-hidden="true" />}
              <h2>{status.tone === 'danger' ? 'What went wrong' : 'What happened'}</h2>
            </div>
            {message && <p className={styles.resultMessage}>{message}</p>}
            {explanation && <p>{explanation}</p>}
            {summary && <Stored text={summary} json={false} />}
            {!message && !explanation && !summary && <p>{status.label}</p>}
            {guidance && <p className={styles.nextCheck}><strong>What to check</strong> {guidance}</p>}
          </div>
          <dl className={styles.facts}>
            <div>
              <dt>Affected record</dt>
              <dd><AboutCell about={entry.about} fallback={entry.space_name} /></dd>
            </div>
            <div>
              <dt>Action by</dt>
              <dd>
                {who.id && who.href ? <Link to={who.href} className={styles.link}>{person}</Link> : person}
                {who.role && <small className={styles.sub}>{who.role}</small>}
                {unlocked && who.sign_in && <small className={styles.sub}>{who.sign_in}</small>}
              </dd>
            </div>
            <div>
              <dt>When · Sydney time</dt>
              <dd>{entry.when ? <Timestamp value={entry.when} wall /> : 'No time was recorded'}</dd>
            </div>
            <div>
              <dt>Activity</dt>
              <dd>{entry.full_type || entry.kind || entry.family_label || 'Not recorded'}
                {entry.device && <small className={styles.sub}>{entry.device}</small>}
              </dd>
            </div>
            {entry.changed && !comparison && <div><dt>Fields listed in the log</dt><dd>{entry.changed}</dd></div>}
          </dl>
          {(comparison || report) && (
            <nav className={styles.entryActions} aria-label="Event details">
              {comparison && <a href="#log-changes"><ArrowDown size={16} aria-hidden="true" />{comparison.title}</a>}
              {report && <Button variant="secondary" size="sm" icon={<Copy size={14} aria-hidden="true" />}
                title="Excludes names, addresses and request values" onClick={() => void copyDiagnostic(report)}>
                Copy diagnostic
              </Button>}
            </nav>
          )}
        </section>
        {entry.stored_notice && <p data-cue-clear className={styles.notice} role="status">{entry.stored_notice}</p>}
        {mainSections.map(section => <Section key={entry.id + section.key} section={section} />)}
        {(call || technical.length > 0 || copies.length > 0 || asStored) && (
          <details className={styles.technical} key={entry.id}>
            <summary data-cue-clear>
              <ChevronDown size={18} className={styles.chevron} aria-hidden="true" />
              <span>Technical details</span>
              {call && <small>{[call.method, call.status && 'HTTP ' + call.status.split(' ')[0], call.took].filter(Boolean).join(' · ')}</small>}
            </summary>
            <div className={styles.layout}>
              {call && (
                <div className={styles.callLine} role="group" aria-label="The request and its result">
                  {call.method && <span className={styles.method}>{call.method}</span>}
                  {call.path && <code className={styles.path}>{call.path}</code>}
                  <Badge tone={call.tone}>{[call.status, call.outcome].filter(Boolean).join(' · ')}</Badge>
                  {call.took && <span className={styles.took}>{call.took}</span>}
                </div>
              )}
              {technical.map(section => <Section key={entry.id + section.key} section={section} />)}
              {asStored ? (
                <>
                  <Card title="Before" description="The copy kept of the values as they were.">
                    <Stored empty={entry.text_page?.empty} text={entry.before} json={entry.is_json} />
                  </Card>
                  <Card title="After" description="The copy kept of the values as they became.">
                    <Stored empty={entry.text_page?.empty} text={entry.after} json={entry.is_json} />
                  </Card>
                  {entry.request ? (
                    <Card title="The request" description="What the device sent, as recorded.">
                      <Stored empty={entry.text_page?.empty} text={entry.request} json={false} />
                    </Card>
                  ) : null}
                </>
              ) : null}

              {copies.length ? (
                <div id="log-stored" className={styles.destination} tabIndex={-1}>
                <Card title="As stored" description="Sensitive fields are hidden. Open a copy to inspect its structure.">
                  <div className={styles.copies}>
                    {copies.map((copy) => (
                      <details key={copy.key} className={styles.copy}>
                        <summary>
                          <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
                          <span>{copy.title}</span>
                          <small>{copy.json ? 'JSON' : 'Text'}</small>
                        </summary>
                        <div className={styles.copyBody}>
                          {copy.json ? <pre className={styles.code}>{copy.text}</pre> : <p className={styles.stored}>{copy.text}</p>}
                        </div>
                      </details>
                    ))}
                  </div>
                </Card>
                </div>
              ) : null}
            </div>
          </details>
        )}

        {entry.related?.length ? (
          <Card title="Related activity" description="See other entries for the same person or record.">
            <ul className={styles.related}>
              {entry.related.map((item) => (
                <li key={item.href}><Link to={item.href}>{item.label}</Link></li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
