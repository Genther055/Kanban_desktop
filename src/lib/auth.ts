import crypto from "crypto";
import { cookies } from "next/headers";
import { SafeUser, UserRecord } from "./types";
import { db } from "./db";

const SESSION_COOKIE_NAME = "kanban_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 рік — вхід 1 раз, далі автоматично

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    "local-dev-kanban-secret-change-in-production-2026"
  );
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

interface SessionPayload {
  userId: string;
  exp: number;
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(data)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!payload.userId || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function toSafeUser(user: UserRecord, includePin = false): SafeUser {
  return {
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    position: user.position ?? null,
    department: user.department,
    secondary_department: user.secondary_department ?? null,
    role: user.role,
    telegram_chat_id: user.telegram_chat_id,
    is_active: user.is_active,
    last_seen_at: user.last_seen_at ?? null,
    created_at: user.created_at,
    ...(includePin ? { pin_code: user.pin_code ?? null } : {}),
  };
}

export async function createSessionCookie(userId: string): Promise<void> {
  const token = signToken({
    userId,
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  });
  const isSecure = Boolean(
    process.env.VERCEL || process.env.COOKIE_SECURE === "true"
  );
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isSecure ? "none" : "lax",
    secure: isSecure,
    ...(isSecure ? { partitioned: true } : {}),
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  } as Parameters<typeof cookieStore.set>[2]);
}

export async function clearSessionCookie(): Promise<void> {
  const isSecure = Boolean(
    process.env.VERCEL || process.env.COOKIE_SECURE === "true"
  );
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: isSecure ? "none" : "lax",
    secure: isSecure,
    ...(isSecure ? { partitioned: true } : {}),
    path: "/",
    maxAge: 0,
  } as Parameters<typeof cookieStore.set>[2]);
}

export async function getCurrentUser(): Promise<SafeUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  const user = await db.getUserById(payload.userId);
  if (!user || !user.is_active) return null;
  return toSafeUser(user, user.role === "admin");
}
