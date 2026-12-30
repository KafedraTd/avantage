import { NextResponse } from "next/server";
import { errorResponse, isResponse, rejectCrossSiteRequest, requireUser } from "@/server/api";
import { onlineUserIds, touchPresence } from "@/server/presence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    if (isResponse(user)) return user;
    touchPresence(user.id);
    return NextResponse.json({ online: onlineUserIds() });
  } catch (error) {
    return errorResponse(error, "Не удалось получить статусы");
  }
}

export async function POST(request: Request) {
  try {
    const crossSite = rejectCrossSiteRequest(request);
    if (crossSite) return crossSite;
    const user = await requireUser();
    if (isResponse(user)) return user;
    touchPresence(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Не удалось обновить статус");
  }
}
