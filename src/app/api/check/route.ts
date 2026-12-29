import { buildReport } from "@/lib/checks";
import { collect } from "@/lib/collect";
import { allow } from "@/lib/rate-limit";
import { CheckError } from "@/lib/safe-fetch";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  const who = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (!allow(who)) return Response.json({ error: "That’s 10 checks in a minute. Wait a little, then try again." }, { status: 429 });

  const body = await request.json().catch(() => null);
  const url = typeof body?.url === "string" ? body.url.slice(0, 2000) : "";

  try {
    const snapshot = await collect(url, process.env.ALLOW_LOCAL === "true");
    return Response.json(buildReport(snapshot));
  } catch (error) {
    if (error instanceof CheckError) return Response.json({ error: error.message }, { status: 422 });
    console.error(error);
    return Response.json({ error: "The check stopped halfway. Try again in a minute." }, { status: 500 });
  }
}
