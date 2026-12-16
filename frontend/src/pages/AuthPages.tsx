import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { homeForRole } from "../auth/RequireAuth";
import { api, ApiError } from "../lib/api";

export function LoginPage() {
  const { user, ready, login } = useAuth();
  const navigate = useNavigate();
  const location=useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (ready && user) {
    return <Navigate to={homeForRole(user.role_name)} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError("Введите логин и пароль.");
      return;
    }
    setSubmitting(true);
    try {
      const me = await login(username.trim(), password);
      const from=(location.state as {from?:{pathname:string;hash:string;search:string}}|null)?.from;
      navigate(me.role_name==="student"&&from?.pathname==="/student/check-in"?from.pathname+from.search+from.hash:homeForRole(me.role_name), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось выполнить вход.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="figma-auth-shell">
      <section className="figma-auth-card figma-login-card">
        <div className="figma-login-brand">
          <img className="university-mark" src="/brand/mirea.svg" width={40} height={40} alt="" />
          <h1>Контур МИРЭА</h1>
        </div>
        <p>Войдите, чтобы перейти к учебным работам.</p>
        {error && <div className="notice notice-error">{error}</div>}
        <form className="form-stack" onSubmit={handleSubmit}>
          <label className="field-label">
            Логин
            <input
              className="text-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </label>
          <label className="field-label">
            Пароль
            <input
              className="text-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <button className="button button-primary button-wide" disabled={submitting} type="submit">
            {submitting ? "Входим…" : "Войти"}
          </button>
        </form>
      </section>
    </div>
  );
}

export function InvitationPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [token, setToken] = useState(params.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneUser, setDoneUser] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Пароль должен содержать не менее 8 символов.");
      return;
    }
    if (password !== confirm) {
      setError("Пароли не совпадают.");
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.auth.acceptInvitation(token.trim(), password);
      setDoneUser(created.username);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось активировать приглашение.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="figma-auth-shell">
      <div className="figma-auth-brand">
        <img className="university-mark" src="/brand/mirea.svg" width={40} height={40} alt=""/>
        <h1>Контур МИРЭА</h1>
      </div>

      <section className="figma-auth-card">
        <h2>Регистрация по приглашению</h2>
        <p>Введите токен от администратора и задайте пароль</p>

        {error && <div className="notice notice-error">{error}</div>}
        {doneUser ? (
          <div className="form-stack">
            <div className="notice notice-success">
              Учётная запись <strong>{doneUser}</strong> успешно активирована.
            </div>
            <button type="button" className="button button-primary button-wide" onClick={() => navigate("/login")}>
              Перейти ко входу
            </button>
          </div>
        ) : (
          <form className="form-stack" onSubmit={handleSubmit}>
            <label className="field-label">
              Токен приглашения
              <input
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Вставьте токен приглашения"
                required
              />
            </label>
            <label className="field-label">
              Новый пароль (минимум 8 символов)
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Придумайте надёжный пароль"
                required
              />
            </label>
            <label className="field-label">
              Повторите пароль
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Повторите пароль"
                required
              />
            </label>
            <button type="submit" className="button button-primary button-wide" disabled={submitting}>
              {submitting ? "Активируем…" : "Завершить регистрацию"}
            </button>
          </form>
        )}

        <Link to="/login" className="button button-quiet auth-invite-link">
          Вернуться ко входу
        </Link>
      </section>
    </div>
  );
}
