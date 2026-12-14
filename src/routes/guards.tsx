import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { evaluateProfileGate, sanitizeNextPath } from "../domain/auth";
import { Spinner } from "../components/ui";
import { useAppAuth } from "./authContext";

function AuthLoadingScreen() {
  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center">
      <Spinner size="lg" label="Loading session" />
    </div>
  );
}

function buildLoginRedirectPath(location: { pathname: string; search: string }): string {
  try {
    if (typeof sessionStorage !== "undefined" && sessionStorage.getItem("quizapp_logout_initiated")) {
      return "/login";
    }
  } catch {
    // Ignore storage access errors
  }
  const target = `${location.pathname}${location.search}`;
  return target && target !== "/" && target !== "/login"
    ? `/login?next=${encodeURIComponent(target)}`
    : "/login";
}

export function RequireGuest({ children }: { children: ReactNode }) {
  const { appState, authReady } = useAppAuth();
  const location = useLocation();

  if (!authReady) {
    return <AuthLoadingScreen />;
  }

  const user = appState.currentUser;
  if (user) {
    const gate = evaluateProfileGate(user);
    if (gate.status === "complete-profile") {
      return <Navigate to={gate.landingPath} replace />;
    }
    if (gate.status === "blocked") {
      return <>{children}</>;
    }
    const next = sanitizeNextPath(new URLSearchParams(location.search).get("next"));
    return <Navigate to={next || gate.landingPath} replace />;
  }

  return <>{children}</>;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { appState, authReady } = useAppAuth();
  const location = useLocation();

  if (!authReady) {
    return <AuthLoadingScreen />;
  }

  const user = appState.currentUser;
  if (!user) {
    return <Navigate to={buildLoginRedirectPath(location)} replace />;
  }

  if (!user.role && location.pathname !== "/complete-profile") {
    return <Navigate to="/complete-profile" replace />;
  }

  return <>{children}</>;
}

export function RequireRole({
  roles,
  children,
}: {
  roles: string[];
  children: ReactNode;
}) {
  const { appState, authReady } = useAppAuth();
  const location = useLocation();

  if (!authReady) {
    return <AuthLoadingScreen />;
  }

  const user = appState.currentUser;
  if (!user) {
    return <Navigate to={buildLoginRedirectPath(location)} replace />;
  }

  const gate = evaluateProfileGate(user);
  if (gate.status === "complete-profile") {
    return <Navigate to={gate.landingPath} replace />;
  }

  if (gate.status === "blocked") {
    return <Navigate to="/login" replace />;
  }

  if (!user.role || !roles.includes(user.role)) {
    return <Navigate to={gate.landingPath} replace />;
  }

  return <>{children}</>;
}
