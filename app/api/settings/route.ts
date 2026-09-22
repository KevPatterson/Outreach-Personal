import { NextResponse } from "next/server";
import { z } from "zod";
import { getSetting, setSetting } from "@/lib/settings";

const SettingsSchema = z.object({
  dailyLimit: z.number().int().min(1).max(500).optional(),
  dryRun: z.boolean().optional(),
  signature: z
    .object({
      name: z.string(),
      title: z.string(),
      phone: z.string(),
    })
    .optional(),
});

export async function GET() {
  try {
    const limits = await getSetting("limits");
    const signature = await getSetting("signature");
    return NextResponse.json({ limits, signature });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const parsed = SettingsSchema.parse(await req.json());
    if (parsed.dailyLimit !== undefined || parsed.dryRun !== undefined) {
      const current = await getSetting("limits");
      await setSetting("limits", {
        dailyLimit: parsed.dailyLimit ?? current.dailyLimit,
        dryRun: parsed.dryRun ?? current.dryRun,
      });
    }
    if (parsed.signature) {
      await setSetting("signature", parsed.signature);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error interno" },
      { status: 400 }
    );
  }
}
