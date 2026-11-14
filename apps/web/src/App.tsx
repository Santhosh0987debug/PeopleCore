import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppErrorBoundary } from './components/app-error-boundary';
import { AppShell } from './components/layout/app-shell';
import { organizationPageContent, peoplePageContent } from './content/planned-pages';
import { DesignSystemPage } from './pages/design-system-page';
import { NotFoundPage } from './pages/not-found-page';
import { OverviewPage } from './pages/overview-page';
import { PlaceholderPage } from './pages/placeholder-page';

export function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<OverviewPage />} />
            <Route path="people" element={<PlaceholderPage content={peoplePageContent} />} />
            <Route
              path="organization"
              element={<PlaceholderPage content={organizationPageContent} />}
            />
            <Route path="design" element={<DesignSystemPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}
