// Proof 1: streams caption events to the test page (Server-Sent Events).

import { history, subscribe, type CaptionEvent } from "@/lib/proof/captions";

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let unsubscribe = () => {};
  let ping: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: CaptionEvent) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      for (const event of history()) send(event);
      unsubscribe = subscribe(send);
      ping = setInterval(() => controller.enqueue(encoder.encode(": ping\n\n")), 15000);
      request.signal.addEventListener("abort", () => {
        unsubscribe();
        if (ping) clearInterval(ping);
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      unsubscribe();
      if (ping) clearInterval(ping);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
