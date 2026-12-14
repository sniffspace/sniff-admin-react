import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

/* A fresh document and storage for every test. */
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* jsdom storage is always available; guarded for symmetry with the app */
  }
});

/* jsdom replaces the global AbortSignal, but Request still comes from Node and
   refuses jsdom's signal ("Expected signal to be an instance of AbortSignal").
   react-router builds a Request on every data-router navigation, so without this
   any test that changes the URL fails. Test environment only; a real browser has
   one AbortSignal and never needs it. */
const NodeRequest = globalThis.Request;
globalThis.Request = class extends NodeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    if (init && 'signal' in init) {
      const { signal: _signal, ...rest } = init;
      super(input, rest);
    } else {
      super(input, init);
    }
  }
} as typeof Request;

/* Every screen a test renders is also checked against the HTML Standard
   (https://html.spec.whatwg.org/), owner rule 30 Nov 2026: the markup left in
   the document when a test ends must have zero errors. Only the content-model
   and attribute rules that describe the standard itself are on; style opinions
   (class naming, inline styles, heading order) are not HTML conformance. */
import { HtmlValidate } from 'html-validate';

const htmlStandard = new HtmlValidate({
  root: true,
  extends: ['html-validate:standard'],
  rules: {
    /* Style preferences, not conformance. */
    'no-inline-style': 'off',
    'class-pattern': 'off',
    'id-pattern': 'off',
    'name-pattern': 'off',
    'prefer-native-element': 'off',
    'no-trailing-whitespace': 'off',
    'attribute-boolean-style': 'off',
    'attribute-empty-style': 'off',
    'void-style': 'off',
    'doctype-style': 'off',
    'element-case': 'off',
    'attr-case': 'off',
    'attr-quotes': 'off',
    'long-title': 'off',
    'heading-level': 'off',
    'require-sri': 'off',
    'tel-non-breaking': 'off',
    'text-content': 'off',
    'no-autoplay': 'off',
    'wcag/h30': 'off',
    'wcag/h32': 'off',
    'wcag/h36': 'off',
    'wcag/h37': 'off',
    'wcag/h63': 'off',
    'wcag/h67': 'off',
    'wcag/h71': 'off',
  },
});

afterEach(async () => {
  if (typeof document === 'undefined') return;
  const markup = document.body.innerHTML;
  if (!markup.trim()) return;
  const report = await htmlStandard.validateString(markup);
  if (report.valid) return;
  const problems = report.results.flatMap((result) =>
    result.messages
      .filter((m) => m.severity === 2)
      .map((m) => {
        /* The opening tag of the element at fault, so the message names the place. */
        let tag = '';
        try {
          tag = (m.selector && document.body.querySelector(m.selector)?.outerHTML.split('>')[0]) || '';
        } catch {
          /* a selector jsdom cannot parse: the rule and message still say what is wrong */
        }
        return `${m.ruleId}: ${m.message} ${tag ? `${tag}>` : ''}`;
      }),
  );
  if (problems.length) throw new Error(`HTML Standard: ${problems.length} error(s)\n${[...new Set(problems)].join('\n')}`);
});
