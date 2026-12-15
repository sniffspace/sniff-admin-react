import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ContentSkeleton, ErrorState, PageSkeleton } from '@/components/common/States';
import { Timestamp } from '@/components/common/Timestamp';
import { knownStatus } from '@/lib/format';
import { toast } from '@/hooks/useToast';

import { logApi, logKeys } from './api';
import type { LogCompareRow, LogFact, LogSection, LogValueGroup, LogValueRow } from './api';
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
  if (state === 'absent') return <span className={styles.valueQuiet}>Not there</span>;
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
              <dt><code>{row.name}</code></dt>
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
                <code>{row.name}</code>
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
  return (
    <>
      <PageHead
        title={entry.title || entry.kind || 'Log entry'}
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
        <Card title="At a glance" description="Sydney time, the person and the affected record." actions={report ? (
          <Button variant="secondary" size="sm" icon={<Copy size={14} aria-hidden="true" />}
            title="Excludes names, addresses and request values" onClick={() => void copyDiagnostic(report)}>
            Copy diagnostic
          </Button>
        ) : undefined}>
          {entry.diagnosis && <p className={styles.diagnosis} data-tone={status.tone}>{entry.diagnosis.explanation}</p>}
          {call ? (
            <div className={styles.callLine} role="group" aria-label="The request and its result">
              {call.method && <span className={styles.method}>{call.method}</span>}
              {call.path && <code className={styles.path}>{call.path}</code>}
              <Badge tone={call.tone}>{[call.status, call.outcome].filter(Boolean).join(' · ')}</Badge>
              {call.took ? <span className={styles.took}>{call.took}</span> : null}
            </div>
          ) : null}
          <dl className={styles.facts}>
            <div>
              <dt>When</dt>
              <dd>{entry.when ? <Timestamp value={entry.when} wall /> : 'No time was recorded'}</dd>
            </div>
            <div>
              <dt>Who</dt>
              <dd>
                {who.id ? (
                  <Link to={who.href ?? `/customers/${who.id}`} className={styles.link}>{who.label ?? (who.name || `Customer #${who.id}`)}</Link>
                ) : (
                  who.label ?? (who.name || 'The system')
                )}
                {who.role ? <small className={styles.sub}>{who.role}</small> : null}
              </dd>
            </div>
            <div>
              <dt>About</dt>
              <dd>
                <AboutCell about={entry.about} fallback={entry.space_name} />
                {entry.about?.hint ? <small className={styles.sub}>{entry.about.hint}</small> : null}
              </dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>
                {entry.full_type || entry.kind || 'Not recorded'}
                <small className={styles.sub}>{entry.family_label}</small>
              </dd>
            </div>
            {unlocked && who.sign_in ? (
              <div>
                <dt>Signed in as</dt>
                <dd>{who.sign_in}</dd>
              </div>
            ) : null}
            {entry.device ? (
              <div>
                <dt>Device</dt>
                <dd>{entry.device}</dd>
              </div>
            ) : null}
            {entry.changed ? (
              <div>
                <dt>Columns changed</dt>
                <dd>{entry.changed}</dd>
              </div>
            ) : null}
          </dl>
          {sections.length > 0 && (
            <nav className={styles.jump} aria-label="Event details">
              {sections.map(section => <a href={'#log-' + section.key} key={section.key}>{section.title}</a>)}
              {copies.length > 0 && <a href="#log-stored">As stored</a>}
            </nav>
          )}
        </Card>

        <Card title="What happened">
          <Stored empty={entry.text_page?.empty} text={entry.summary} json={false} />
        </Card>

        {entry.stored_notice ? <p className={styles.notice} role="status">{entry.stored_notice}</p> : null}

        {sections.map((section) => <Section key={entry.id + section.key} section={section} />)}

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

        {entry.related?.length ? (
          <Card title="Look further" description="Open the log already filtered to what this entry has in common with others.">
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
