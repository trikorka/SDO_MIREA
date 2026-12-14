import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "./AuthContext";
import type { UserRole } from "../lib/types";

export function RequireAuth() {
  const { user, ready } = useAuth();
  const location = useLocation();

  if (!ready) return <div className="screen-loader">Загружаем личный кабинет…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

export function RequireRole({ roles, children }: { roles: UserRole[]; children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="screen-loader">Загружаем личный кабинет…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role_name)) return <Navigate to={homeForRole(user.role_name)} replace />;
  return <>{children}</>;
}

export function homeForRole(role: UserRole) {
  if (role === "teacher") return "/teacher";
  if (role === "admin") return "/admin";
  return "/student";
}
