import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router";
import { Compass } from "lucide-react";
import { AppLayout } from "./components/layout/AppLayout";
import { EmptyState, LoadingBlock } from "./components/ui";
import { LiveDataProvider } from "./context/LiveDataProvider";
import { I18nProvider } from "./i18n/I18nProvider";
import { useI18n } from "./i18n/context";

// Each page is its own chunk, so the first load only fetches what it shows.
const OverviewPage = lazy(() => import("./pages/Overview"));
const InfrastructurePage = lazy(() => import("./pages/Infrastructure"));
const ServicesPage = lazy(() => import("./pages/Services"));
const AlertsPage = lazy(() => import("./pages/Alerts"));
const SettingsPage = lazy(() => import("./pages/Settings"));

function Page({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="card">
          <LoadingBlock rows={6} />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

function NotFound() {
  const { t } = useI18n();
  return (
    <div className="card">
      <EmptyState
        icon={Compass}
        title={t("Page not found")}
        description={t("The page you are looking for does not exist.")}
        action={
          <Link to="/" className="btn-primary">
            {t("Back to overview")}
          </Link>
        }
      />
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <BrowserRouter>
        <LiveDataProvider>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<Page><OverviewPage /></Page>} />
            <Route path="infrastructure" element={<Page><InfrastructurePage /></Page>} />
            <Route path="services" element={<Page><ServicesPage /></Page>} />
            <Route path="alerts" element={<Page><AlertsPage /></Page>} />
            <Route path="settings" element={<Page><SettingsPage /></Page>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        </LiveDataProvider>
      </BrowserRouter>
    </I18nProvider>
  );
}
