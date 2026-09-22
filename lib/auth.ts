import { cookies } from "next/headers";
import crypto from "crypto";

const COOKIE_NAME = "op_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 días

function secret(): string {
  return process.env.SESSION_SECRET || process.env.APP_PASSWORD || "";
}

/** Firma HMAC-SHA256 del valor de la cookie. */
function sign(value: string): string {
  return crypto.createHmac("sha256", secret()).update(value).digest("hex");
}

export function createSessionCookie(): void {
  const value = `ok.${sign("ok")}`;
  cookies().set(COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: MAX_AGE,
    path: "/",
  });
}

export function destroySessionCookie(): void {
  cookies().set(COOKIE_NAME, "", { maxAge: 0, path: "/" });
}

export function isValidSession(): boolean {
  const value = cookies().get(COOKIE_NAME)?.value;
  if (!value) return false;
  const [payload, signature] = value.split(".");
  return sign(payload) === signature;
}

export function checkPassword(password: string): boolean {
  const expected = process.env.APP_PASSWORD;
  if (!expected) return false;
  return crypto.timingSafeEqual(
    Buffer.from(password.padEnd(64).slice(0, 64)),
    Buffer.from(expected.padEnd(64).slice(0, 64))
  );
}
