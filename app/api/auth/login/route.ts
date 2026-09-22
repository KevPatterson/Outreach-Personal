import { NextResponse } from "next/server";
import { checkPassword, createSessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const { password } = (await req.json()) as { password?: string };
    if (!password || !checkPassword(password)) {
      return NextResponse.json({ error: "Contraseña incorrecta." }, { status: 401 });
    }
    createSessionCookie();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Petición inválida." }, { status: 400 });
  }
}
