import { NextResponse, type NextRequest } from "next/server";

/**
 * Protección de la app de un solo usuario.
 * La cookie de sesión tiene formato "ok.<hmac-sha256>"; se verifica con
 * Web Crypto (el middleware corre en Edge runtime, sin node:crypto).
 */

const COOKIE_NAME = "op_session";

async function hmacSha256(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Rutas públicas: login y assets.
  if (pathname.startsWith("/api/auth/login") || pathname.startsWith("/_next")) {
    return NextResponse.next();
  }

  const secret = process.env.SESSION_SECRET || process.env.APP_PASSWORD || "";
  const cookie = req.cookies.get(COOKIE_NAME)?.value ?? "";
  const [payload, signature] = cookie.split(".");
  const expected = payload ? await hmacSha256(secret, payload) : "";

  if (payload !== "ok" || signature !== expected) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    // En la página raíz el login se muestra en el cliente (no redirigimos,
    // así el wizard sigue siendo la única pantalla).
    const res = NextResponse.next();
    res.headers.set("x-unauthenticated", "1");
    return res;
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*", "/"],
};
