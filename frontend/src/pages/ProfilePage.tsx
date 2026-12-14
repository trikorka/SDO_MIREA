import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, ShieldCheck, User as UserIcon } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { AvatarSquare } from "../components/ui/FigmaUI";
import { getRoleLabel } from "../lib/format";

export function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Профиль</h1>
          <p className="muted">Учётная запись и управление текущей сессией</p>
        </div>
      </div>

      <div className="profile-page-grid">
        <section className="card">
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon"><UserIcon size={16} /></span>
              <h2>Учётная запись</h2>
            </div>
          </div>
          <div className="profile-hero">
            <AvatarSquare name={user.full_name} size="lg" tone="blue" />
            <div>
              <h2>{user.full_name}</h2>
              <div className="inline-actions">
                <span className="status-badge status-info">{getRoleLabel(user.role_name)}</span>
                <span className="status-badge status-neutral">@{user.username}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon"><ShieldCheck size={16} /></span>
              <h2>Завершить сеанс?</h2>
            </div>
          </div>
          <p className="muted" style={{ marginTop: 0, marginBottom: 16 }}>
            После выхода текущий токен доступа будет отозван на сервере. Для продолжения работы потребуется повторный вход.
          </p>
          <button
            type="button"
            className="button button-primary button-wide"
            disabled={busy}
            onClick={handleLogout}
          >
            <LogOut size={15} /> {busy ? "Выходим…" : "Выйти из аккаунта"}
          </button>
        </section>
      </div>
    </>
  );
}
