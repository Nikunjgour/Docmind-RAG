// Chat list ka order, do chats ki limit aur current document ki jaanch yahaan hoti hai.
import { RequestError } from "../utils/RequestError.js";
import { publicChat } from "../utils/publicChat.js";

// Ek account ki tabs se aayi list updates ko order mein chalao.
export async function inOrder(lists, userId, work) {
  const previous = lists.get(userId) ?? Promise.resolve();
  // Pichhli request fail ho tab bhi agli request ko chalne do.
  const pending = previous.then(
    () => work(),
    () => work(),
  );
  lists.set(userId, pending);
  try {
    return await pending;
  } finally {
    if (lists.get(userId) === pending) lists.delete(userId);
  }
}

// User ki list khaali ho toh pehli chat banao.
export async function list(db, userId) {
  const chats = await db.listChats(userId);
  if (!chats.length) chats.push(await db.createChat(userId, chats));
  return chats.map(publicChat);
}

// Do chats ke baad nayi chat banane se roko.
export async function create(db, userId) {
  const chats = await db.listChats(userId);
  if (chats.length >= 2) throw new RequestError("Max 2 chats. Delete one to start a new one.", 409);
  const chat = await db.createChat(userId, chats);
  return publicChat(chat);
}

// Owner ki chat hatao aur bachi list do. Last chat thi toh ek nayi banegi.
export async function remove(db, chat) {
  await db.deleteChat(chat);
  return list(db, chat.userId);
}

// Chat ka public metadata aur poora transcript saath do.
export async function messages(db, chat) {
  return { chat: publicChat(chat), messages: await db.history(chat.chatId) };
}

// Sirf chuni hui chat busy rakho. Owner aur revision match hon tabhi kaam chalao.
export async function withChat({ db, busy }, userId, chatId, expected, work) {
  const key = userId + ":" + chatId;
  if (busy.has(key)) throw new RequestError("This chat is busy. Try again shortly.", 409);
  busy.add(key);
  try {
    const chat = await db.findChat(userId, chatId);
    if (!chat) throw new RequestError("Chat not found. Refresh your chat list.", 404);
    if (expected !== undefined && expected !== (chat.document?.revision ?? "general")) {
      throw new RequestError(
        "The document changed in another tab. Check the current file and try again.",
        412,
      );
    }
    return await work(chat);
  } finally {
    busy.delete(key);
  }
}
