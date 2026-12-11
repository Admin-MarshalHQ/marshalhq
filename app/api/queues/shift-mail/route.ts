import { shiftMailTopic } from "@/lib/shift-mail-retry";
import { processShiftRetry, retryTiming } from "@/lib/shift-mail-worker";

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "production" ||
      request.headers.get("ce-vqsqueuename") !== shiftMailTopic ||
      request.headers.get("ce-type") !== "com.vercel.queue.v2beta") {
    return new Response(null, { status: 404 });
  }
  const { handleCallback } = await import("@vercel/queue");
  const consume = handleCallback(processShiftRetry, { retry: retryTiming });
  return consume(request);
}
