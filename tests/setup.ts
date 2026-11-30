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
