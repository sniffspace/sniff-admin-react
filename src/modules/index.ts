import { lazy } from 'react';
import { redirect, type RouteObject } from 'react-router';
import { NotFound } from '@/app/RouteError';

/**
 * Every module registers its routes here. Pages are lazy so each module is its
 * own chunk and the first paint carries only the shell. `Component` (not an
 * element) keeps this file plain TypeScript. Module order follows the registry
 * in data/modules.ts.
 */
const DashboardPage = lazy(() => import('./dashboard/DashboardPage'));
const ProfilePage = lazy(() => import('./profile/ProfilePage'));
const NewAdminUserPage = lazy(() => import('./access/NewAdminUserPage'));
const CustomerNewPage = lazy(() => import('./customers/CustomerNewPage'));
const AdminUsersPage = lazy(() => import('./access/AdminUsersPage'));
const RolesPage = lazy(() => import('./access/RolesPage'));
const RoleEditorPage = lazy(() => import('./access/RoleEditorPage'));
const CustomersPage = lazy(() => import('./customers/CustomersPage'));
const CustomerDetailPage = lazy(() => import('./customers/CustomerDetailPage'));
const CustomerEditPage = lazy(() => import('./customers/CustomerEditPage'));
const DogsPage = lazy(() => import('./dogs/DogsPage'));
const DogDetailPage = lazy(() => import('./dogs/DogDetailPage'));
const DogEditPage = lazy(() => import('./dogs/DogEditPage'));
const DogNewPage = lazy(() => import('./dogs/DogNewPage'));
const SpacesPage = lazy(() => import('./spaces/SpacesPage'));
const SpaceDetailPage = lazy(() => import('./spaces/SpaceDetailPage'));
const SpaceEditPage = lazy(() => import('./spaces/SpaceEditPage'));
const IncidentReportsPage = lazy(() => import('./incidents/IncidentReportsPage'));
const IncidentReportPage = lazy(() => import('./incidents/IncidentReportPage'));
const ReviewsPage = lazy(() => import('./reviews/ReviewsPage'));
const ReviewDetailPage = lazy(() => import('./reviews/ReviewDetailPage'));
const ReviewEditPage = lazy(() => import('./reviews/ReviewEditPage'));
const BookingsPage = lazy(() => import('./bookings/BookingsPage'));
const BookingDetailPage = lazy(() => import('./bookings/BookingDetailPage'));
const BookingCalendarPage = lazy(() => import('./bookings/BookingCalendarPage'));
const GuestBookingsPage = lazy(() => import('./bookings/GuestBookingsPage'));
const HostPayoutsPage = lazy(() => import('./finance/HostPayoutsPage'));
const HostPayoutDetailPage = lazy(() => import('./finance/HostPayoutDetailPage'));
const HostCompletedPaymentsPage = lazy(() => import('./finance/HostCompletedPaymentsPage'));
const SSBankPage = lazy(() => import('./finance/SSBankPage'));
const TransactionsPage = lazy(() => import('./finance/TransactionsPage'));
const GiftCardsPage = lazy(() => import('./gift-cards/GiftCardsPage'));
const GiftCardDetailPage = lazy(() => import('./gift-cards/GiftCardDetailPage'));
const GiftCardFormPage = lazy(() => import('./gift-cards/GiftCardFormPage'));
const MediaPage = lazy(() => import('./media/MediaPage'));
const MediaFormPage = lazy(() => import('./media/MediaFormPage'));
const MediaDetailPage = lazy(() => import('./media/MediaDetailPage'));
const AppPagesPage = lazy(() => import('./app-pages/AppPagesPage'));
const BuilderPagesPage = lazy(() => import('./builder/BuilderPagesPage'));
const LibraryPage = lazy(() => import('./builder/LibraryPage'));
const LibraryEntryPage = lazy(() => import('./builder/LibraryEntryPage'));
const RedirectsPage = lazy(() => import('./builder/RedirectsPage'));
const SharedPartPage = lazy(() => import('./builder/SharedPartPage'));
const BuilderEntryPage = lazy(() => import('./builder/BuilderEntryPage'));
const SpaceAlertsPage = lazy(() => import('./space-alerts/SpaceAlertsPage'));
const SpaceAlertDetailPage = lazy(() => import('./space-alerts/SpaceAlertDetailPage'));
const SpaceAlertFormPage = lazy(() => import('./space-alerts/SpaceAlertFormPage'));
const CouponsPage = lazy(() => import('./coupons/CouponsPage'));
const CouponDetailPage = lazy(() => import('./coupons/CouponDetailPage'));
const CouponFormPage = lazy(() => import('./coupons/CouponFormPage'));
const ChatWorkspace = lazy(() => import('./chat/ChatWorkspace'));
const SiteConfigPage = lazy(() => import('./site-config/SiteConfigPage'));
const LogsPage = lazy(() => import('./logs/LogsPage'));
const LogDetailPage = lazy(() => import('./logs/LogDetailPage'));

export const MODULE_ROUTES: RouteObject[] = [
  { index: true, Component: DashboardPage },
  /* The signed-in admin's own profile (the top bar's "My profile"): every admin may open it. */
  { path: 'profile', Component: ProfilePage },
  { path: 'system/settings', Component: SiteConfigPage },
  { path: 'admins', Component: AdminUsersPage },
  { path: 'admins/new', Component: NewAdminUserPage },
  { path: 'roles', Component: RolesPage },
  { path: 'roles/:id', Component: RoleEditorPage },
  { path: 'customers', Component: CustomersPage },
  { path: 'customers/new', Component: CustomerNewPage },
  { path: 'customers/:id', Component: CustomerDetailPage },
  { path: 'customers/:id/edit', Component: CustomerEditPage },
  { path: 'dogs', Component: DogsPage },
  { path: 'dogs/new', Component: DogNewPage },
  { path: 'dogs/:id', Component: DogDetailPage },
  { path: 'dogs/:id/edit', Component: DogEditPage },
  { path: 'spaces', Component: SpacesPage },
  { path: 'spaces/logs', loader: () => redirect('/spaces') },
  { path: 'spaces/:id', Component: SpaceDetailPage },
  { path: 'spaces/:id/edit', Component: SpaceEditPage },
  { path: 'spaces/new', Component: SpaceEditPage },
  { path: 'incident-reports', Component: IncidentReportsPage },
  { path: 'incident-reports/:id', Component: IncidentReportPage },
  { path: 'reviews', Component: ReviewsPage },
  { path: 'reviews/:id', Component: ReviewDetailPage },
  { path: 'reviews/:id/edit', Component: ReviewEditPage },
  { path: 'bookings', Component: BookingsPage },
  { path: 'bookings/calendar', Component: BookingCalendarPage },
  { path: 'bookings/guests', Component: GuestBookingsPage },
  /* Not built yet: it stays the not-found page rather than reading as a booking id. */
  { path: 'bookings/new', Component: NotFound },
  { path: 'bookings/:id', Component: BookingDetailPage },
  { path: 'finance/payouts', Component: HostPayoutsPage },
  { path: 'finance/payouts/:hostId', Component: HostPayoutDetailPage },
  { path: 'finance/payouts/completed', Component: HostCompletedPaymentsPage },
  { path: 'finance/payouts/completed/:hostId', Component: HostPayoutDetailPage },
  { path: 'finance/ss-bank', Component: SSBankPage },
  { path: 'finance/transactions', Component: TransactionsPage },
  /* SniffBank (Customer wallets, one guest's wallet, the banking explorer) is switched off for now - owner, 26 Nov
     2026. Its pages stay in ./finance/ (SniffBankPage, GuestWalletPage, BankingExplorerPage); add their four routes
     and the two menu entries back (data/modules.ts) to bring it back, and node-admin's /api/sniffbank line. */
  { path: 'marketing/gift-cards', Component: GiftCardsPage },
  { path: 'marketing/gift-cards/new', Component: GiftCardFormPage },
  { path: 'marketing/gift-cards/:id', Component: GiftCardDetailPage },
  { path: 'marketing/gift-cards/:id/edit', Component: GiftCardFormPage },
  { path: 'marketing/coupons', Component: CouponsPage },
  { path: 'marketing/coupons/new', Component: CouponFormPage },
  { path: 'marketing/coupons/:id', Component: CouponDetailPage },
  { path: 'marketing/coupons/:id/edit', Component: CouponFormPage },
  { path: 'marketing/media', Component: MediaPage },
  { path: 'marketing/media/new', Component: MediaFormPage },
  { path: 'marketing/media/:id', Component: MediaDetailPage },
  { path: 'marketing/media/:id/edit', Component: MediaFormPage },
  { path: 'marketing/pages', Component: AppPagesPage },
  { path: 'marketing/pages/site/library/:kind', Component: LibraryPage },
  { path: 'marketing/pages/site/library/:kind/:key', Component: LibraryEntryPage },
  { path: 'marketing/pages/site/library/:kind/:key/edit', Component: LibraryEntryPage },
  { path: 'marketing/pages/site/redirects', Component: RedirectsPage },
  { path: 'marketing/pages/site/:part', Component: SharedPartPage },
  { path: 'marketing/pages/site/:part/edit', Component: SharedPartPage },
  { path: 'marketing/pages/new', Component: BuilderPagesPage },
  { path: 'marketing/pages/:key', Component: BuilderEntryPage },
  { path: 'marketing/pages/:key/edit', Component: BuilderEntryPage },
  { path: 'marketing/space-alerts', Component: SpaceAlertsPage },
  { path: 'marketing/space-alerts/new', Component: SpaceAlertFormPage },
  { path: 'marketing/space-alerts/:id', Component: SpaceAlertDetailPage },
  { path: 'marketing/space-alerts/:id/edit', Component: SpaceAlertFormPage },
  { path: 'system/logs', Component: LogsPage },
  { path: 'system/logs/:id', Component: LogDetailPage },
  { path: 'communication/chat', Component: ChatWorkspace },
  { path: 'communication/chat/:id', Component: ChatWorkspace },
];
