// SSE headers, heartbeat aur connection band hone ka kaam yahaan rakho.
// Auth aur validation ke baad hi stream kholo taaki pehle ke errors JSON mein milein.
function start(res) {
  const controller = new AbortController();
  const { signal } = controller;
  res.once("close", () => controller.abort());
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  // Har event ka JSON ek hi line par rakho, Markdown ki newlines bhi safe rahengi.
  function emit(event, data) {
    if (!res.destroyed && !res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
  // Lambi tool request ke dauran proxy connection khula rakho.
  const heartbeat = setInterval(() => {
    if (!res.destroyed) res.write(": waiting\n\n");
  }, 15000);
  return { signal, emit, heartbeat };
}

// Kaam poora hone par stream band karo. Beech ki error SSE se bhejo.
export async function stream(res, work) {
  const { signal, emit, heartbeat } = start(res);
  try {
    await work({ signal, emit });
  } catch (err) {
    if (!signal.aborted)
      emit("error", {
        error:
          err.status === 429
            ? "AI quota reached. Try again later."
            : "The reply was interrupted. Please try again.",
      });
  } finally {
    clearInterval(heartbeat);
    if (!res.destroyed) res.end();
  }
}
