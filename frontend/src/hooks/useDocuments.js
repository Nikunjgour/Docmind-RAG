// Active chat ka upload, replacement aur removal sambhalo.
import { useRef, useState } from "react";
import { request, upload } from "../services/api";

// File ki request ke saath current chat ka revision bhi bhejo.
function useFileActions(chat, drawer, input) {
  const { activeId, revision, run, updateChat, drafts, setDraft, setMessages, setNotice } = chat;
  const [progress, setProgress] = useState(0);
  // File badalne par active chat ka draft aur messages hatao.
  function clear() {
    setMessages([]);
    setDraft("");
    drafts.current.delete(activeId);
    requestAnimationFrame(() => input.current?.focus());
  }

  // Current revision match ho toh file hata kar general mode dikhao.
  function removeDocument() {
    drawer.current.close();
    run("remove", async () => {
      updateChat(await request("/chats/" + activeId + "/document", "DELETE", undefined, { revision }));
      clear();
      setNotice("Document removed");
    });
  }
  // File upload karo aur nayi summary dikhao.
  function submitFile(file) {
    setProgress(0);
    run("upload", async () => {
      const info = await upload(activeId, file, setProgress, revision);
      updateChat(info.chat);
      if (!info.skipped) clear();
      setNotice(info.skipped ? "This file is already loaded." : "Document ready to chat");
    });
  }
  return { removeDocument, submitFile, progress };
}

// File picker aur replacement dialog ko upload handlers ke saath jodo.
export function useDocuments(chat, drawer, input) {
  const { doc, busy, setNotice, setError } = chat;
  const actions = useFileActions(chat, drawer, input);
  const { submitFile } = actions;
  const [pending, setPending] = useState(null);
  const confirm = useRef(null);
  const picker = useRef(null);
  // Selected file ka size aur type check karo, replacement par poochho.
  function choose(files) {
    if (!files.length || busy || doc === undefined) return;
    drawer.current.close();
    setNotice("");
    if (files.length > 1) return setError("Choose one document at a time.");
    const file = files[0];
    if (!/\.(pdf|txt)$/i.test(file.name) || !file.size || file.size > 10485760) {
      return setError("Choose a non-empty PDF or TXT file up to 10 MB.");
    }
    if (!doc) return submitFile(file);
    setPending(file);
    confirm.current.showModal();
  }
  // File picker kholo aur busy hone par controls lock rakho.
  const browse = () => picker.current.click();
  return { ...actions, picker, confirm, pending, setPending, browse, choose };
}
