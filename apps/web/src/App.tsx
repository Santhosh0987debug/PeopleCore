import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/auth-provider';
import { PublicOnlyRoute, RequireAuth } from './auth/auth-routes';
import { AppErrorBoundary } from './components/app-error-boundary';
import { AppShell } from './components/layout/app-shell';
import { organizationPageContent, peoplePageContent } from './content/planned-pages';
import { DesignSystemPage } from './pages/design-system-page';
import { LoginPage } from './pages/login-page';
import { NotFoundPage } from './pages/not-found-page';
import { OverviewPage } from './pages/overview-page';
import { PlaceholderPage } from './pages/placeholder-page';
import { RegisterPage } from './pages/register-page';

export function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="login" element={<LoginPage />} />
              <Route path="register" element={<RegisterPage />} />
            </Route>

            <Route element={<RequireAuth />}>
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
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
