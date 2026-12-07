import type { ComponentProps } from 'react';
import { flushSync } from 'react-dom';
import { RouterProvider } from 'react-router';

type AdminRouterProps = { router: ComponentProps<typeof RouterProvider>['router'] };

/**
 * ReactDOM's flushSync in the shape the router's prop asks for (it returns nothing, not the callback's result).
 *
 * @param fn - The router's state update.
 * @returns Nothing.
 */
const flushNow = (fn: () => unknown): undefined => {
  flushSync(fn);
  return undefined;
};

/**
 * Draws the admin's pages, with ReactDOM's flushSync handed to the router (what react-router/dom's own
 * RouterProvider does; that entry point loads a second copy of the router in the Node test runner, so the app
 * and its tests share this one instead). With it, a navigation that asks for flushSync is drawn at once rather
 * than as a transition. Every list's filter, sort and page change asks (useServerTable), so a second change
 * made straight after the first is built on it, never on the address as it was before (owner, 4 Dec 2026).
 *
 * @param props.router - The data router to draw: the app's browser router, or a memory router in a test.
 * @returns The router's pages.
 */
export function AdminRouter({ router }: AdminRouterProps) {
  return <RouterProvider router={router} flushSync={flushNow} />;
}
