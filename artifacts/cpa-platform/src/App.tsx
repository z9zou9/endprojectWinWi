import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/lib/theme";
import NotFound from "@/pages/not-found";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useAuth } from "@workspace/replit-auth-web";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { AnimatePresence, motion } from "framer-motion";
import NotificationPermissionModal, { useNotificationPrompt } from "@/components/NotificationPermissionModal";
import { useEffect, useRef } from "react";

import LandingPage from "./pages/LandingPage";
import Dashboard from "./pages/Dashboard";
import Offers from "./pages/Offers";
import Activity from "./pages/Activity";
import Withdrawals from "./pages/Withdrawals";
import Profile from "./pages/Profile";
import Notifications from "./pages/Notifications";

import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminOffers from "./pages/admin/AdminOffers";
import AdminWithdrawals from "./pages/admin/AdminWithdrawals";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminFraud from "./pages/admin/AdminFraud";
import AdminConversions from "./pages/admin/AdminConversions";
import AdminTraffic from "./pages/admin/AdminTraffic";
import AdminLogs from "./pages/admin/AdminLogs";
import AdminMessages from "./pages/admin/AdminMessages";
import AdminSendPoints from "./pages/admin/AdminSendPoints";
import AdminPointDiscount from "./pages/admin/AdminPointDiscount";
import AdminPushNotification from "./pages/admin/AdminPushNotification";
import AdminBannedWallets from "./pages/admin/AdminBannedWallets";
import AdminCoupons from "./pages/admin/AdminCoupons";
import AdminClans from "./pages/admin/AdminClans";
import AdminLiveOffers from "./pages/admin/AdminLiveOffers";
import AdminManualRefund from "./pages/admin/AdminManualRefund";
import AdminOfferwallRates from "./pages/admin/AdminOfferwallRates";
import AdminNetProfit from "./pages/admin/AdminNetProfit";
import AdminOfferwallPartners from "./pages/admin/AdminOfferwallPartners";
import Clans from "./pages/Clans";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import CookiePolicy from "./pages/CookiePolicy";

const queryClient = new QueryClient();

function PushNotificationSetup() {
  const { user } = useAuth();
  usePushNotifications(!!user);
  return null;
}

function NotificationPromptController() {
  const { user } = useAuth();
  const { visible, show, handleClose, sessionDismissed } = useNotificationPrompt();
  const prevUserRef = useRef<string | null | undefined>(undefined);
  const initialCheckDone = useRef(false);

  useEffect(() => {
    const curr = user?.id ?? null;
    const prev = prevUserRef.current;

    if (prev !== undefined && prev === null && curr !== null) {
      const timer = setTimeout(() => {
        if (!sessionDismissed()) show();
      }, 2500);
      prevUserRef.current = curr;
      return () => clearTimeout(timer);
    }

    if (curr && !initialCheckDone.current) {
      initialCheckDone.current = true;
      const timer = setTimeout(() => {
        if (!sessionDismissed()) show();
      }, 4000);
      return () => clearTimeout(timer);
    }

    prevUserRef.current = curr;
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AnimatePresence>
      {visible && <NotificationPermissionModal onClose={handleClose} />}
    </AnimatePresence>
  );
}

// Disable browser scroll restoration so logos are always visible on refresh
if (typeof window !== "undefined" && "scrollRestoration" in history) {
  history.scrollRestoration = "manual";
}

// Scroll to top on every route change
function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [location]);
  return null;
}

const pageVariants = {
  initial:  { opacity: 0, y: 16 },
  animate:  { opacity: 1, y: 0,  transition: { duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] } },
  exit:     { opacity: 0, y: -8, transition: { duration: 0.22, ease: [0.55, 0, 1, 0.45] } },
};

function Router() {
  const [location] = useLocation();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location}
        variants={pageVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        style={{ width: "100%" }}
      >
        <Switch>
          <Route path="/" component={LandingPage} />
          <Route path="/dashboard" component={Dashboard} />
          <Route path="/offers" component={Offers} />
          <Route path="/activity" component={Activity} />
          <Route path="/withdrawals" component={Withdrawals} />
          <Route path="/profile" component={Profile} />
          <Route path="/notifications" component={Notifications} />
          <Route path="/clans" component={Clans} />

          <Route path="/admin" component={AdminDashboard} />
          <Route path="/admin/offers" component={AdminOffers} />
          <Route path="/admin/withdrawals" component={AdminWithdrawals} />
          <Route path="/admin/live-offers" component={AdminLiveOffers} />
          <Route path="/admin/manual-refund" component={AdminManualRefund} />
          <Route path="/admin/users" component={AdminUsers} />
          <Route path="/admin/fraud" component={AdminFraud} />
          <Route path="/admin/conversions" component={AdminConversions} />
          <Route path="/admin/traffic" component={AdminTraffic} />
          <Route path="/admin/logs" component={AdminLogs} />
          <Route path="/admin/messages" component={AdminMessages} />
          <Route path="/admin/send-points" component={AdminSendPoints} />
          <Route path="/admin/point-discount" component={AdminPointDiscount} />
          <Route path="/admin/offerwall-rates" component={AdminOfferwallRates} />
          <Route path="/admin/net-profit" component={AdminNetProfit} />
          <Route path="/admin/offerwall-partners" component={AdminOfferwallPartners} />
          <Route path="/admin/push-notifications" component={AdminPushNotification} />
          <Route path="/admin/banned-wallets" component={AdminBannedWallets} />
          <Route path="/admin/coupons" component={AdminCoupons} />
          <Route path="/admin/clans" component={AdminClans} />

          <Route path="/privacy-policy" component={PrivacyPolicy} />
          <Route path="/terms-of-service" component={TermsOfService} />
          <Route path="/cookie-policy" component={CookiePolicy} />

          <Route component={NotFound} />
        </Switch>
      </motion.div>
    </AnimatePresence>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
              <ScrollToTop />
              <PushNotificationSetup />
              <NotificationPromptController />
              <Router />
            </WouterRouter>
            <Toaster />
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
