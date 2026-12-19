// Live reply, Stop aur interrupted draft ko current chat mein rakho.
import { useEffect, useRef } from "react";
import { request } from "../services/api";

// Tool chip, token ya sources se reply ki nayi copy do.
function nextReply(reply, event, data) {
  if (event === "tool") return { ...reply, toolsUsed: [...reply.toolsUsed, data.name] };
  if (event === "token") return { ...reply, answer: reply.answer + data.text };
  if (event === "sources") return { ...reply, sources: data.sources };
  return reply;
}

// Done par title aur answer finalize karo. Adhura reply session mein nahi rehta.
async function streamTurn(state, value, controller) {
  const { activeId, revision, messages, setMessages, updateChat } = state;
  const message = value.trim();
  const turn = [...messages, { message }];
  let reply = { answer: "", sources: [], toolsUsed: [], streaming: true };
  setMessages([...turn, reply]);

  // Tool chip, live Markdown aur sources ko usi reply mein update karo.
  function onEvent(event, data) {
    if (controller.signal.aborted) return;
    reply = nextReply(reply, event, data);
    setMessages([...turn, reply]);
  }
  const { chat, ...metadata } = await request(
    "/chats/" + activeId + "/chat",
    "POST",
    { message },
    { revision, signal: controller.signal, onEvent },
  );
  updateChat(chat);
  setMessages([...turn, { ...reply, answer: reply.answer.trim(), ...metadata, streaming: false }]);
}

// Reply fail ho toh draft lautao aur composer par focus karo.
async function generate(state, value, generation, input) {
  const { messages, setMessages, setDraft, setNotice } = state;
  const controller = generation.current;
  try {
    await streamTurn(state, value, controller);
  } catch (err) {
    setMessages(messages);
    setDraft(value);
    if (controller.signal.aborted) {
      setNotice("Generation stopped. Your question is back in the composer.");
      return;
    }
    throw err;
  } finally {
    generation.current = null;
    requestAnimationFrame(() => input.current?.focus());
  }
}

// Current chat ke liye send aur stop handlers do.
export function useReply(state, input) {
  const { busy, doc, setDraft, run } = state;
  const generation = useRef(null);

  // Logout ya screen band hone par chalti hui request cancel karo.
  useEffect(() => () => generation.current?.abort(), []);

  // Stop button se sirf isi reply ka network connection band karo.
  function stop() {
    generation.current?.abort();
  }
  // Message bhejo, reply dikhao aur failure par draft lautao.
  function send(value) {
    const message = value.trim();
    if (!message || busy || doc === undefined) return;
    setDraft("");
    const controller = new AbortController();
    generation.current = controller;
    run("chat", () => generate(state, value, generation, input));
  }
  return { send, stop };
}
