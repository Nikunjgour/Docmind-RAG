// SSE bytes ko poore events mein badlo aur done par final metadata do.
// Network chunks ko UTF-8 text mein jodo. Ek event kai reads mein toot sakta hai.
export async function readEvents(body, onEvent) {
  if (!body) throw new Error("The server did not send a reply.");
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      // Khali line tak ka poora event padho. Heartbeat comments ko chhod do.
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop();
      for (const frame of frames) {
        if (!frame || frame.startsWith(":")) continue;
        const { event, data } = parseFrame(frame);
        if (event === "error") throw new Error(data.error);
        if (event === "done") return data;
        onEvent(event, data);
      }
    }
    // Done ke bina connection khatam hua toh answer ko saved mat maano.
    throw new Error("Connection lost. Check the chat before sending again.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

// Frame ki event aur data lines se ek JSON event banao.
function parseFrame(frame) {
  const lines = frame.split(/\r?\n/);
  const event = lines
    .find((line) => line.startsWith("event:"))
    ?.slice(6)
    .trim();
  const data = JSON.parse(
    lines
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5))
      .join("\n"),
  );
  return { event, data };
}
