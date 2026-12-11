import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import type { AdminAuditClient } from './api/adminAuditClient.js';
import type { AdminConsentsClient } from './api/adminConsentsClient.js';
import type { AdminMessagesClient } from './api/adminMessagesClient.js';
import type { AdminBotNumbersClient } from './api/adminBotNumbersClient.js';
import type { AdminUsersClient } from './api/adminUsersClient.js';
import type { AuthClient } from './api/authClient.js';
import type { BotNumbersClient } from './api/botNumbersClient.js';
import type { BotTradesClient } from './api/botTradesClient.js';
import type { StrategySignalsClient } from './api/strategySignalsClient.js';
import type { BotsClient } from './api/botsClient.js';
import type { BotCheckClient } from './api/botCheckClient.js';
import type { ContactClient } from './api/contactClient.js';
import type { ProposalsClient } from './api/proposalsClient.js';
import type { ThreadsClient } from './api/threadsClient.js';
import {
  RequireAccepted,
  RequireAdmin,
  RequireAuth,
  RequireGuest,
  RequireVerified,
} from './routing/guards.js';
import { RouteFocus } from './routing/RouteFocus.js';
import type { SessionSync } from './lib/sessionSync.js';
import { ACCESSIBILITY_PATH } from './lib/legalPaths.js';
import { AmountsProvider } from './contexts/amounts/AmountsContext.js';
import { AnnouncerProvider } from './contexts/AnnouncerContext.js';
import { AdminAuditClientProvider } from './contexts/AdminAuditClientContext.js';
import { AdminConsentsClientProvider } from './contexts/AdminConsentsClientContext.js';
import { AdminMessagesClientProvider } from './contexts/AdminMessagesClientContext.js';
import { AdminBotNumbersClientProvider } from './contexts/AdminBotNumbersClientContext.js';
import { AdminUsersClientProvider } from './contexts/AdminUsersClientContext.js';
import { AuthProvider } from './contexts/AuthContext.js';
import { BotNumbersClientProvider } from './contexts/BotNumbersClientContext.js';
import { BotTradesClientProvider } from './contexts/BotTradesClientContext.js';
import { StrategySignalsClientProvider } from './contexts/StrategySignalsClientContext.js';
import { BotsClientProvider } from './contexts/BotsClientContext.js';
import { BotCheckClientProvider } from './contexts/BotCheckClientContext.js';
import { ContactClientProvider } from './contexts/ContactClientContext.js';
import { ProposalsClientProvider } from './contexts/ProposalsClientContext.js';
import { ThemeProvider } from './contexts/ThemeContext.js';
import { ThreadsClientProvider } from './contexts/ThreadsClientContext.js';
import { UnreadCountProvider } from './contexts/UnreadCountContext.js';
import { WaitingDecisionsProvider } from './contexts/WaitingDecisionsContext.js';
import { HeldOrdersClientProvider } from './contexts/HeldOrdersClientContext.js';
import { ExchangeStatusClientProvider } from './contexts/ExchangeStatusClientContext.js';
import type { HeldOrdersClient } from './api/heldOrdersClient.js';
import type { ExchangeStatusClient } from './api/exchangeStatusClient.js';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage.js';
import { LoginPage } from './pages/auth/LoginPage.js';
import { RegisterPage } from './pages/auth/RegisterPage.js';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage.js';
import { ClaimAddressPage } from './pages/auth/ClaimAddressPage.js';
import { UndoEmailChangePage } from './pages/auth/UndoEmailChangePage.js';
import { TwoFactorLoginPage } from './pages/auth/TwoFactorLoginPage.js';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage.js';
import { AccountPage } from './pages/account/AccountPage.js';
import { AddPasswordPage } from './pages/account/AddPasswordPage.js';
import { ConfirmEmailChangePage } from './pages/account/ConfirmEmailChangePage.js';
import { AccountDeletedPage } from './pages/account/AccountDeletedPage.js';
import { DataExportPage } from './pages/account/DataExportPage.js';
import { DeleteAccountPage } from './pages/account/DeleteAccountPage.js';
import { AdminAuditPage } from './pages/admin/audit/AdminAuditPage.js';
import { AdminConsentsPage } from './pages/admin/consents/AdminConsentsPage.js';
import { AdminMessagesPage } from './pages/admin/messages/AdminMessagesPage.js';
import { AdminThreadPage } from './pages/admin/messages/AdminThreadPage.js';
import { MessagesPage } from './pages/messages/MessagesPage.js';
import { ThreadPage } from './pages/messages/ThreadPage.js';
import { AdminUserPage } from './pages/admin/users/AdminUserPage.js';
import { AdminUsersPage } from './pages/admin/users/AdminUsersPage.js';
import { ContactPage } from './pages/contact/ContactPage.js';
import { HelpPage } from './pages/help/HelpPage.js';
import { HomePage } from './pages/home/HomePage.js';
import { AcceptLegalPage } from './pages/legal/AcceptLegalPage.js';
import { AccessibilityPage } from './pages/legal/AccessibilityPage.js';
import { LegalDocumentPage } from './pages/legal/LegalDocumentPage.js';
import { GuideEditPage } from './pages/guides/GuideEditPage.js';
import { BotPage } from './pages/bot/BotPage.js';
import { MyBotsPage } from './pages/my-bots/MyBotsPage.js';
import { SwitchAccountPage } from './pages/my-bots/SwitchAccountPage.js';
import { NotFoundPage } from './pages/system/NotFoundPage.js';
import { RouteErrorBoundary } from './pages/system/RouteErrorBoundary.js';
import { StartTradingPage } from './pages/strategies/StartTradingPage.js';
import { StrategiesPage } from './pages/strategies/StrategiesPage.js';
import { StrategyCreatePage } from './pages/strategies/StrategyCreatePage.js';
import { StrategyDetailPage } from './pages/strategies/StrategyDetailPage.js';

// The gallery of the DNA (docs/design/foundations.md) exists in development only: in a production build `import.meta.env.DEV` is
// false, this is `null`, and the import is dropped with it, so a visitor can neither reach the page nor download its code.
const DnaGallery = import.meta.env.DEV
  ? lazy(() =>
      import('./dna/gallery/DnaGallery.js').then((module) => ({ default: module.DnaGallery })),
    )
  : null;

export interface AppProps {
  readonly client: AuthClient;
  readonly botsClient: BotsClient;
  readonly adminUsersClient: AdminUsersClient;
  readonly adminAuditClient: AdminAuditClient;
  readonly adminConsentsClient: AdminConsentsClient;
  readonly adminMessagesClient: AdminMessagesClient;
  readonly contactClient: ContactClient;
  readonly botCheckClient: BotCheckClient;
  readonly threadsClient: ThreadsClient;
  readonly proposalsClient: ProposalsClient;
  readonly heldOrdersClient: HeldOrdersClient;
  readonly exchangeStatusClient: ExchangeStatusClient;
  readonly botNumbersClient: BotNumbersClient;
  readonly adminBotNumbersClient: AdminBotNumbersClient;
  readonly strategySignalsClient: StrategySignalsClient;
  readonly botTradesClient: BotTradesClient;
  /** Tells the other open tabs who signed in or out (iron rule S9). Nobody, when left out. */
  readonly sessionSync?: SessionSync | undefined;
}

export const App = ({
  client,
  botsClient,
  adminUsersClient,
  adminAuditClient,
  adminConsentsClient,
  adminMessagesClient,
  contactClient,
  botCheckClient,
  threadsClient,
  proposalsClient,
  heldOrdersClient,
  exchangeStatusClient,
  botNumbersClient,
  adminBotNumbersClient,
  strategySignalsClient,
  botTradesClient,
  sessionSync,
}: AppProps) => (
  <ThemeProvider>
    <AuthProvider client={client} sync={sessionSync}>
      <BotsClientProvider client={botsClient}>
        <AdminUsersClientProvider client={adminUsersClient}>
          <AdminAuditClientProvider client={adminAuditClient}>
            <AdminConsentsClientProvider client={adminConsentsClient}>
              <AdminMessagesClientProvider client={adminMessagesClient}>
                <ContactClientProvider client={contactClient}>
                  <BotCheckClientProvider client={botCheckClient}>
                    <ThreadsClientProvider client={threadsClient}>
                      <ProposalsClientProvider client={proposalsClient}>
                        <HeldOrdersClientProvider client={heldOrdersClient}>
                          <ExchangeStatusClientProvider client={exchangeStatusClient}>
                            <BotNumbersClientProvider client={botNumbersClient}>
                              <AdminBotNumbersClientProvider client={adminBotNumbersClient}>
                                <StrategySignalsClientProvider client={strategySignalsClient}>
                                  <BotTradesClientProvider client={botTradesClient}>
                                    <UnreadCountProvider>
                                      <WaitingDecisionsProvider>
                                        <AmountsProvider>
                                          <AnnouncerProvider>
                                            <RouteErrorBoundary>
                                              <Routes>
                                                <Route path="/" element={<HomePage />} />
                                                <Route element={<RequireGuest />}>
                                                  <Route
                                                    path="/register"
                                                    element={<RegisterPage />}
                                                  />
                                                  <Route path="/login" element={<LoginPage />} />
                                                  <Route
                                                    path="/login/2fa"
                                                    element={<TwoFactorLoginPage />}
                                                  />
                                                  <Route
                                                    path="/forgot-password"
                                                    element={<ForgotPasswordPage />}
                                                  />
                                                </Route>
                                                {/* Open to everyone: the emailed link must work for whoever holds it, signed in or not. */}
                                                <Route
                                                  path="/reset-password"
                                                  element={<ResetPasswordPage />}
                                                />
                                                <Route
                                                  path="/undo-email-change"
                                                  element={<UndoEmailChangePage />}
                                                />
                                                {/* The link for an address that an unverified account holds: whoever has the inbox opens an account on it. */}
                                                <Route
                                                  path="/claim-address"
                                                  element={<ClaimAddressPage />}
                                                />
                                                {/* Where a deleted account lands: public, there is nothing left to sign in to. */}
                                                <Route
                                                  path="/account-deleted"
                                                  element={<AccountDeletedPage />}
                                                />
                                                {/* Open to everyone: the people who most need help are the ones who cannot sign in. */}
                                                <Route path="/help" element={<HelpPage />} />
                                                <Route path="/contact" element={<ContactPage />} />
                                                {/* Open to everyone: the documents are read before signing up, and from the footer. */}
                                                <Route
                                                  path="/legal/terms"
                                                  element={<LegalDocumentPage document="terms" />}
                                                />
                                                <Route
                                                  path="/legal/privacy"
                                                  element={<LegalDocumentPage document="privacy" />}
                                                />
                                                <Route
                                                  path="/legal/risk"
                                                  element={<LegalDocumentPage document="risk" />}
                                                />
                                                {/* Open to everyone, signed in or not: iron rule A6, linked from every foot. */}
                                                <Route
                                                  path={ACCESSIBILITY_PATH}
                                                  element={<AccessibilityPage />}
                                                />
                                                {/* Signed in is all these ask: the page that collects the answer to new documents, and the person's own
                                conversations with the support. The API asks for a session and nothing else for the conversations, so a
                                person who has not verified the address or accepted the new policy can still read an answer and write back. */}
                                                <Route element={<RequireAuth />}>
                                                  <Route
                                                    path="/legal/accept"
                                                    element={<AcceptLegalPage />}
                                                  />
                                                  <Route
                                                    path="/messages"
                                                    element={<MessagesPage />}
                                                  />
                                                  <Route
                                                    path="/messages/:id"
                                                    element={<ThreadPage />}
                                                  />
                                                </Route>
                                                <Route element={<RequireAccepted />}>
                                                  <Route
                                                    path="/verify-email"
                                                    element={<VerifyEmailPage />}
                                                  />
                                                </Route>
                                                <Route element={<RequireVerified />}>
                                                  <Route
                                                    path="/strategies"
                                                    element={<StrategiesPage />}
                                                  />
                                                  <Route
                                                    path="/strategies/:id"
                                                    element={<StrategyDetailPage />}
                                                  />
                                                  <Route
                                                    path="/strategies/:id/start"
                                                    element={<StartTradingPage />}
                                                  />
                                                  <Route
                                                    path="/bots/:id/switch-account"
                                                    element={<SwitchAccountPage />}
                                                  />
                                                  <Route
                                                    path="/account/add-password"
                                                    element={<AddPasswordPage />}
                                                  />
                                                  <Route
                                                    path="/account/confirm-email"
                                                    element={<ConfirmEmailChangePage />}
                                                  />
                                                </Route>
                                                {/* Open to an account that has not accepted the documents in force: its bots (to stop them)
                and its account. The API closes what starts or moves a bot. */}
                                                <Route
                                                  element={<RequireVerified allowUnacceptedLegal />}
                                                >
                                                  <Route path="/bots" element={<MyBotsPage />} />
                                                  <Route path="/bots/:id" element={<BotPage />} />
                                                  <Route
                                                    path="/account"
                                                    element={<AccountPage />}
                                                  />
                                                  {/* The link from the data-export email: a right of the person, not a part of the product. */}
                                                  <Route
                                                    path="/account/export"
                                                    element={<DataExportPage />}
                                                  />
                                                  {/* The link from the deletion email: also a right of the person (even with documents to accept). */}
                                                  <Route
                                                    path="/account/delete"
                                                    element={<DeleteAccountPage />}
                                                  />
                                                </Route>
                                                <Route element={<RequireAdmin />}>
                                                  <Route
                                                    path="/strategies/new"
                                                    element={<StrategyCreatePage />}
                                                  />
                                                  <Route
                                                    path="/guides/:exchange/edit"
                                                    element={<GuideEditPage />}
                                                  />
                                                  <Route
                                                    path="/admin/users"
                                                    element={<AdminUsersPage />}
                                                  />
                                                  <Route
                                                    path="/admin/users/:id"
                                                    element={<AdminUserPage />}
                                                  />
                                                  <Route
                                                    path="/admin/audit"
                                                    element={<AdminAuditPage />}
                                                  />
                                                  <Route
                                                    path="/admin/consents"
                                                    element={<AdminConsentsPage />}
                                                  />
                                                  <Route
                                                    path="/admin/messages"
                                                    element={<AdminMessagesPage />}
                                                  />
                                                  <Route
                                                    path="/admin/messages/:id"
                                                    element={<AdminThreadPage />}
                                                  />
                                                </Route>
                                                {DnaGallery !== null && (
                                                  <Route
                                                    path="/dev/dna"
                                                    element={
                                                      <Suspense fallback={null}>
                                                        <DnaGallery />
                                                      </Suspense>
                                                    }
                                                  />
                                                )}
                                                <Route path="*" element={<NotFoundPage />} />
                                              </Routes>
                                            </RouteErrorBoundary>
                                            <RouteFocus />
                                          </AnnouncerProvider>
                                        </AmountsProvider>
                                      </WaitingDecisionsProvider>
                                    </UnreadCountProvider>
                                  </BotTradesClientProvider>
                                </StrategySignalsClientProvider>
                              </AdminBotNumbersClientProvider>
                            </BotNumbersClientProvider>
                          </ExchangeStatusClientProvider>
                        </HeldOrdersClientProvider>
                      </ProposalsClientProvider>
                    </ThreadsClientProvider>
                  </BotCheckClientProvider>
                </ContactClientProvider>
              </AdminMessagesClientProvider>
            </AdminConsentsClientProvider>
          </AdminAuditClientProvider>
        </AdminUsersClientProvider>
      </BotsClientProvider>
    </AuthProvider>
  </ThemeProvider>
);
