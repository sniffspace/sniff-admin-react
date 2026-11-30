# sniff-admin-react

The SniffSpace **admin panel** — React 19 + Vite + TypeScript, in front of `sniff-admin-node`.
Same database, same concepts and the same look as the customer app (its colours, Poppins, radius
and spacing are the design tokens), built to the standard of the reference ERP project.

Plan, scope and progress: `../docs/ADMIN-REBUILD-PLAN.md`. Design rules: `../docs/ADMIN-DESIGN-SYSTEM.md`.

## Run it

```
cp .env.example .env      # /api is proxied to http://localhost:3004 in development
npm install
npm run dev               # http://localhost:5173
npm run check             # typecheck -> eslint -> vitest
npm run build             # production bundle in dist/ (served by Apache; public/.htaccess routes the SPA)
```

Everything configurable comes from `.env` (`VITE_*` keys only — nothing secret belongs in a browser
bundle). No URL is written into the code.

## Layout

```
src/
  main.tsx                  entry
  app/                      App, routes (lazy per module), AppLayout, RequireSession, RequirePermission, RouteError, providers
  lib/                      http (envelope boundary), session, queryClient, format (money / clocks / text)
  types/                    common, auth, table, form, module — the contracts list/form pages are written against
  data/                     modules (registry), nav, permissions
  context/                  AuthContext + useAuth, useTheme
  hooks/                    useServerTable (URL-backed server-driven table state), useToast
  components/ui             Button, Field, Card/StatCard, Badge, PageHead
  components/common         ServerTable, FilterPanel, Pagination, SearchInput, ConfirmDialog, Toast, PawLoader, States
  components/layout         Sidebar, Header
  modules/<module>/         one folder per admin area (registered in modules/index.ts):
                            api.ts, *Page.tsx (routed screens), *Dialog(s).tsx, parts, CSS modules
  styles/                   tokens.css (SniffSpace palette, light + dark), global.css
tests/                      vitest + testing-library (every test lives here, none inside src/)
```

## File names

| What | Name | Example |
|---|---|---|
| Module folder | kebab-case, the same name as the node-admin module | `gift-cards/`, `space-alerts/` |
| Routed screen | PascalCase + `Page` | `BookingsPage.tsx`, `SignInPage.tsx`, `DashboardPage.tsx` |
| Other component | PascalCase | `CancelBookingDialog.tsx`, `IncomeChart.tsx` |
| CSS module | the component it styles, or the module when several files share it | `SignInPage.module.css`, `Bookings.module.css` |
| Hook | camelCase starting with `use` | `useServerTable.ts`, `useIdentityAccess.ts` |
| Other TypeScript (helpers, API) | camelCase | `api.ts`, `googleAddress.ts`, `openInvoice.ts` |
| Test | kebab-case of what it tests + `.test.ts(x)`, in `tests/` | `bookings-cancel.test.tsx`, `use-server-table.test.ts` |

## Rules every module keeps

- Lists are **server-driven**: page, per page, sort, search and every filter go to the API; state lives
  in the URL (refresh/back/share keep it); `useServerTable` + `ServerTable` + `FilterPanel` + `Pagination`.
- Every screen states what it needs: a module's `permission` in `data/modules.ts`; buttons that write
  check `can('spaces.edit')` before they render.
- Messages are the API's own words, shown in a toast (10 s, like the app) or inline next to the field.
- Save buttons are always enabled; validation explains, it never disables (team decision CHANGE-268).
- Australian English everywhere a person reads; dates in the right clock (`lib/format`).
- Loading = the paw; empty states say why; error states offer retry; everything keyboard- and
  screen-reader-friendly.

## Signing in

Two ways, chosen by `VITE_ADMIN_AUTH_URL` (owner, 26 Nov 2026: "old ki tarah"):

- **Set** (the SniffSpace sign-in page, myAdmin's way): `/sign-in` sends the admin to
  `VITE_ADMIN_AUTH_URL?app=new-admin`; the sign-in page (sniff-new-authentication, with its own
  `NEW_ADMIN_RETURN_URL` pointing at this app's `/auth/callback`) checks the password and the
  emailed code, then sends the admin back to `/auth/callback?chkkey=…&token=…`. `AuthCallback.tsx`
  takes the link out of the address bar, sends it to the API once, and opens the page the admin wanted.
- **Not set** (or not a plain http(s) address): the admin's own two-step form on `/sign-in`. If the
  API has its sign-in page switched on, it answers `sign_in_elsewhere` and the form goes there instead.
