// Chat list, saved ID, drafts aur loading state ko account ke andar rakho.
import { useEffect, useRef, useState } from "react";
import { loadChats, request } from "../services/api";

// Transcript ko chat bubbles ke format mein badlo.
function bubble({ role, text, ...info }) {
  if (role === "user") return { message: text };
  return { ...info, answer: text };
}

// API call ke dauraan buttons lock karo aur stale chat par refresh karo.
function useChatTask(activeId, openChat) {
  const [busy, setBusy] = useState("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Success message thodi der baad hatao.
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(id);
  }, [notice]);

  // Action chalate waqt controls lock karo aur errors UI ko do.
  async function run(action, task) {
    setBusy(action);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (err) {
      // Doosre tab mein chat badle toh fresh list se screen milao.
      if ([404, 409, 412].includes(err.status)) {
        try {
          await openChat(await loadChats(), activeId);
        } catch {
          setError("Could not refresh your chats. Reload the page to try again.");
          return;
        }
      }
      setError(err.message);
    } finally {
      setBusy("");
    }
  }
  return { run, busy, error, setError, notice, setNotice };
}

// Selected conversation aur uske draft ko yaad rakho.
function useHistory(userId) {
  const activeKey = "docmind-active-chat:" + userId;
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const active = chats.find((chat) => chat.chatId === activeId);
  const doc = active?.document;
  const drafts = useRef(new Map());
  const revision = doc?.revision ?? "general";
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  // Updated summary ko list mein isi chat ki jagah rakho.
  function updateChat(updated) {
    setChats((list) => list.map((item) => (item.chatId === updated.chatId ? updated : item)));
  }

  // List aur ID se conversation kholo, purane chat ka draft bachao.
  async function openChat(list, id) {
    const selected = list.find((item) => item.chatId === id) ?? list[0];
    const { chat, messages: history } = await request("/chats/" + selected.chatId + "/messages");
    if (activeId && activeId !== chat.chatId) drafts.current.set(activeId, draft);
    setChats(list.map((item) => (item.chatId === chat.chatId ? chat : item)));
    setActiveId(chat.chatId);
    localStorage.setItem(activeKey, chat.chatId);
    setMessages(history.map(bubble));

    if (chat.chatId !== activeId) setDraft(drafts.current.get(chat.chatId) ?? "");
  }
  const selection = { activeKey, chats, activeId, setActiveId, doc, revision };
  const transcript = { drafts, messages, setMessages, draft, setDraft };
  return { ...selection, ...transcript, updateChat, openChat };
}

// Nayi chat banana aur current chat badalna ek hi jagah se chalao.
function useChatList(history, task, drawer) {
  const { activeKey, activeId, chats, openChat } = history;
  const { run } = task;
  // Pehli baar account ki list aur last active chat kholo.
  useEffect(() => {
    load();
  }, []);
  // Account ki saved ID se history restore karo.
  function load() {
    run("loading", async () => openChat(await loadChats(), localStorage.getItem(activeKey)));
  }

  // Chuni hui ID se chat badlo aur mobile menu band karo.
  function switchChat(id) {
    drawer.current.close();
    run("switch", () => openChat(chats, id));
  }

  // Nayi chat banao aur uske khaali messages dikhao.
  function newChat() {
    drawer.current.close();
    run("new", async () => {
      const created = await request("/chats", "POST");
      await openChat([...chats, created], created.chatId);
    });
  }
  return { load, switchChat, newChat };
}

// Confirmation ke baad hi selected chat delete karo.
function useDeleteChat(history, task, drawer) {
  const { activeId, openChat, drafts, setActiveId, setMessages, setDraft } = history;
  const { run, setNotice } = task;
  const [deleting, setDeleting] = useState(null);
  const deleteDialog = useRef(null);
  // Chuni hui chat ka naam confirmation mein dikhao.
  function askDelete(chat) {
    drawer.current.close();
    setDeleting(chat);
    deleteDialog.current.showModal();
  }

  // Confirmation milne par chat hatao aur bachi hui chat kholo.
  function deleteChat() {
    deleteDialog.current.close();
    run("delete", async () => {
      const list = await request("/chats/" + deleting.chatId, "DELETE", undefined, {
        revision: deleting.document?.revision ?? "general",
      });
      if (deleting.chatId === activeId) {
        setActiveId(null);
        setMessages([]);
        setDraft("");
      }
      await openChat(list, activeId);
      drafts.current.delete(deleting.chatId);
      setNotice("Chat deleted");
    });
  }
  return { deleting, setDeleting, deleteDialog, askDelete, deleteChat };
}

// User ID se chat screen ke data aur actions do.
export function useChats(userId, drawer) {
  const history = useHistory(userId);
  const task = useChatTask(history.activeId, history.openChat);
  const list = useChatList(history, task, drawer);
  const deletion = useDeleteChat(history, task, drawer);
  return { ...history, ...task, ...list, ...deletion };
}
