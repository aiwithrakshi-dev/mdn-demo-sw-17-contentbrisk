import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { AppLayout } from "./components/app/AppLayout";
import { FullPageLoader } from "./components/app/common";
import type { NavKey } from "@shared/stages";

const Landing = lazy(() => import("./pages/Landing"));
const Login = lazy(() => import("./pages/auth/Login"));
const Signup = lazy(() => import("./pages/auth/Signup"));
const ForgotPassword = lazy(() => import("./pages/auth/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/auth/ResetPassword"));
const InviteAccept = lazy(() => import("./pages/auth/InviteAccept"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Trending = lazy(() => import("./pages/Trending"));
const Pipeline = lazy(() => import("./pages/Pipeline"));
const Library = lazy(() => import("./pages/Library"));
const Brands = lazy(() => import("./pages/Brands"));
const Team = lazy(() => import("./pages/Team"));
const Approvals = lazy(() => import("./pages/Approvals"));
const Settings = lazy(() => import("./pages/Settings"));
const Profile = lazy(() => import("./pages/Profile"));

function Protected({ nav, page: Page }: { nav: NavKey; page: React.ComponentType }) {
  return (
    <AppLayout nav={nav}>
      <Suspense fallback={<FullPageLoader />}>
        <Page />
      </Suspense>
    </AppLayout>
  );
}

function Router() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Switch>
        <Route path="/" component={Landing} />
        <Route path="/login" component={Login} />
        <Route path="/signup" component={Signup} />
        <Route path="/forgot-password" component={ForgotPassword} />
        <Route path="/reset-password/:token" component={ResetPassword} />
        <Route path="/invite/:token" component={InviteAccept} />
        <Route path="/onboarding" component={Onboarding} />
        <Route path="/dashboard">{() => <Protected nav="dashboard" page={Dashboard} />}</Route>
        <Route path="/trending">{() => <Protected nav="trending" page={Trending} />}</Route>
        <Route path="/pipeline">{() => <Protected nav="pipeline" page={Pipeline} />}</Route>
        <Route path="/library">{() => <Protected nav="library" page={Library} />}</Route>
        <Route path="/brands">{() => <Protected nav="brands" page={Brands} />}</Route>
        <Route path="/team">{() => <Protected nav="team" page={Team} />}</Route>
        <Route path="/approvals">{() => <Protected nav="approvals" page={Approvals} />}</Route>
        <Route path="/settings">{() => <Protected nav="settings" page={Settings} />}</Route>
        <Route path="/profile">{() => <Protected nav="dashboard" page={Profile} />}</Route>
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <TooltipProvider>
        <Toaster theme="dark" richColors closeButton position="top-right" />
        <Router />
      </TooltipProvider>
    </ErrorBoundary>
  );
}

export default App;
