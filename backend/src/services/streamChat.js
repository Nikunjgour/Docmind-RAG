// Gemini stream ke parts padho aur UI ko sirf visible reply bhejo.
import { models } from "./embeddings.js";
import { chat } from "./agent.js";
import { getWeather } from "./weather.js";

// Ek Gemini turn padho. Tool ke parts aur signatures loop ko do, sirf visible text UI ko bhejo.
async function readTurn(request, signal, emit, startStream) {
  signal.throwIfAborted();
  const stream = await startStream({ ...request, config: { ...request.config, abortSignal: signal } });
  const parts = [];
  const calls = [];
  let text = "";
  let finish;
  for await (const chunk of stream) {
    signal.throwIfAborted();
    const candidate = chunk.candidates?.[0];
    if (candidate?.finishReason) finish = candidate.finishReason;
    const incoming = candidate?.content?.parts ?? [];
    parts.push(...incoming);
    for (const part of incoming) {
      if (part.functionCall) calls.push(part.functionCall);
    }
    // Forced search, reasoning aur function arguments ko answer mein mat dikhao.
    if (calls.length || request.config.toolConfig) continue;
    for (const part of incoming) {
      if (part.thought || !part.text) continue;
      text += part.text;
      emit("token", { text: part.text });
    }
  }
  // Adhoora stream ya tool se pehle aaya text final answer ki tarah save na ho.
  if (finish !== "STOP" || (calls.length && text.trim())) throw new Error("Incomplete Gemini turn");
  return { text, functionCalls: calls, candidates: [{ content: { role: "model", parts } }] };
}

// Purana agent loop hi use karo. Har turn ko stream karo aur poora jawab DB ke liye lautao.
export async function streamChat(
  history,
  message,
  tools,
  { signal, emit },
  startStream = (request) => models().generateContentStream(request),
) {
  let sent = "";
  // Tool chalne se pehle chip aur answer milte hi uska text bhejo.
  function forward(event, data) {
    signal.throwIfAborted();
    if (event === "token") sent += data.text;
    emit(event, data);
  }
  const result = await chat(
    history,
    message,
    tools,
    (request) => readTurn(request, signal, forward, startStream),
    (city) => getWeather(city, fetch, signal),
    (name) => forward("tool", { name }),
  );
  // Score kam ho toh local fallback ka koi Gemini token nahi hota.
  if (!sent.trim()) forward("token", { text: result.answer });
  return result;
}
