const TOKEN_KEY = "pothole_admin_token";
const EXPIRES_KEY = "pothole_admin_expires";
const USER_KEY = "pothole_admin_user";

export interface AdminSession {
  token: string;
  username: string;
}

export function loadSession(): AdminSession | null {
  try {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const expiresAt = Number(sessionStorage.getItem(EXPIRES_KEY) ?? 0);
    if (!token || !expiresAt || Date.now() >= expiresAt) {
      clearSession();
      return null;
    }
    return {
      token,
      username: sessionStorage.getItem(USER_KEY) ?? "admin",
    };
  } catch {
    return null;
  }
}

export function saveSession(token: string, expiresInSeconds: number, username: string): AdminSession {
  const session: AdminSession = { token, username };
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(EXPIRES_KEY, String(Date.now() + expiresInSeconds * 1000));
    sessionStorage.setItem(USER_KEY, username);
  } catch {
    // Sin sessionStorage el token vive solo en memoria durante esta vista.
  }
  return session;
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(EXPIRES_KEY);
    sessionStorage.removeItem(USER_KEY);
  } catch {
    // Nada que limpiar.
  }
}
