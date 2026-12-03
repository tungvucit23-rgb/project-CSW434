import { config } from "../config.js";
import { HttpError } from "../utils.js";

/**
 * Minimal Firebase Auth REST client (Identity Toolkit v1) for the compatibility
 * endpoints POST /auth/login, /auth/register, /auth/forgot-password and the
 * re-authentication step of /auth/change-password. Admin SDK has no password login.
 * https://firebase.google.com/docs/reference/rest/auth
 *
 * Passwords and tokens are never logged; error bodies are reduced to Firebase's code.
 */
const TIMEOUT_MS = 10_000;

function baseUrl() {
  const emulator = config.firebase.authEmulatorHost;
  return emulator
    ? `http://${emulator}/identitytoolkit.googleapis.com/v1`
    : "https://identitytoolkit.googleapis.com/v1";
}
function apiKey() {
  // The emulator accepts any key; the cloud needs the Web app apiKey (a public identifier).
  return config.firebaseWebApiKey || (config.firebase.authEmulatorHost ? "emulator" : "");
}

export type IdentityError = { status: number; code: string };
/** Map Firebase error codes to safe HTTP errors without revealing whether an email exists. */
export function identityError(firebaseCode: string): HttpError {
  const code = firebaseCode.split(" ")[0].split(":")[0].trim();
  switch (code) {
    case "EMAIL_NOT_FOUND":
    case "INVALID_PASSWORD":
    case "INVALID_LOGIN_CREDENTIALS":
    case "USER_DISABLED":
      return new HttpError(401, "Email hoặc mật khẩu không đúng.", "INVALID_CREDENTIALS");
    case "EMAIL_EXISTS":
      return new HttpError(409, "Email đã được sử dụng.", "EMAIL_EXISTS");
    case "WEAK_PASSWORD":
      return new HttpError(400, "Mật khẩu quá yếu; dùng ít nhất 8 ký tự.", "VALIDATION_ERROR");
    case "INVALID_EMAIL":
    case "MISSING_EMAIL":
    case "MISSING_PASSWORD":
      return new HttpError(400, "Email hoặc mật khẩu chưa hợp lệ.", "VALIDATION_ERROR");
    case "TOO_MANY_ATTEMPTS_TRY_LATER":
      return new HttpError(429, "Quá nhiều lần thử; vui lòng chờ.", "RATE_LIMITED");
    case "OPERATION_NOT_ALLOWED":
      return new HttpError(503, "Đăng nhập email/mật khẩu chưa được bật trong Firebase.", "AUTH_PROVIDER_DISABLED");
    default:
      return new HttpError(503, "Dịch vụ đăng nhập tạm thời không khả dụng.", "AUTH_UNAVAILABLE");
  }
}

async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const key = apiKey();
  if (!key) throw new HttpError(503, "Chưa cấu hình FIREBASE_WEB_API_KEY.", "AUTH_UNAVAILABLE");
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}/${method}?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new HttpError(503, "Không kết nối được dịch vụ đăng nhập.", "AUTH_UNAVAILABLE");
  }
  const json: any = await response.json().catch(() => ({}));
  if (!response.ok) throw identityError(String(json?.error?.message || ""));
  return json as T;
}

type TokenResponse = { idToken: string; localId: string; email?: string };

export const identity = {
  signInWithPassword: (email: string, password: string) =>
    call<TokenResponse>("accounts:signInWithPassword", { email, password, returnSecureToken: true }),
  signUp: (email: string, password: string) =>
    call<TokenResponse>("accounts:signUp", { email, password, returnSecureToken: true }),
  signInWithCustomToken: (token: string) =>
    call<TokenResponse>("accounts:signInWithCustomToken", { token, returnSecureToken: true }),
  /** Resolves silently when the email has no account, so the caller cannot enumerate users. */
  async sendPasswordReset(email: string) {
    try {
      await call("accounts:sendOobCode", { requestType: "PASSWORD_RESET", email });
    } catch (error) {
      if (error instanceof HttpError && error.code === "INVALID_CREDENTIALS") return;
      throw error;
    }
  },
};
