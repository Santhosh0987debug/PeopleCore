import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { AuthLoadingScreen } from '../components/auth/auth-loading-screen';
import { getInternalRedirect } from '../lib/redirect';
import { useAuth } from './auth-context';

export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'unauthenticated') {
    return (
      <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }

  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'authenticated') {
    return <Navigate to={getInternalRedirect(location.state)} replace />;
  }

  return <Outlet />;
}
