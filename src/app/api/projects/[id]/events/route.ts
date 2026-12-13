import { badRequest, isResponse, requireMembership, requireUser } from "@/server/api";
import { subscribeProject } from "@/server/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const { id } = await params;
  const membership = await requireMembership(id, user.id);
  if (!membership) return badRequest("Нет доступа к проекту", 403);

  const encoder = new TextEncoder();
  let cleanup: () => void = () => undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const write = (payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          cleanup();
        }
      };
      const unsubscribe = subscribeProject(id, write);
      const keepalive = setInterval(() => write({ type: "ping", at: Date.now() }), 25000);
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepalive);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // соединение уже закрыто
        }
      };
      request.signal.addEventListener("abort", cleanup, { once: true });
      write({ type: "connected", at: Date.now() });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
