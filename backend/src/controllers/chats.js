// Chat requests ka input padho aur JSON ya SSE mein result bhejo.
import * as chats from "../services/chats.js";
import { answer, prepare } from "../services/conversation.js";
import { accessChat } from "../middleware/chatAccess.js";
import { stream } from "../utils/sse.js";

// Signed-in user ki chat list bhejo.
export async function list(req, res) {
  const result = await chats.inOrder(req.app.locals.lists, req.userId, () =>
    chats.list(req.app.locals.db, req.userId),
  );
  res.json(result);
}

// Nayi chat ke metadata ke saath 201 do.
export async function create(req, res) {
  const result = await chats.inOrder(req.app.locals.lists, req.userId, () =>
    chats.create(req.app.locals.db, req.userId),
  );
  res.status(201).json(result);
}

// Delete ko baaki list updates ke saath order mein chalao.
export async function remove(req, res) {
  const result = await chats.inOrder(req.app.locals.lists, req.userId, () =>
    accessChat(req, (chat) => chats.remove(req.app.locals.db, chat)),
  );
  res.json(result);
}

// Owner ko uski chat ki history bhejo.
export async function messages(req, res) {
  const result = await accessChat(req, (chat) => chats.messages(req.app.locals.db, chat));
  res.json(result);
}

// Pehle JSON validation karo, phir SSE se tool aur reply bhejo.
export async function reply(req, res) {
  const services = req.app.locals;
  await accessChat(req, async (chat) => {
    const turn = await prepare(services.db, chat, req.body?.message);
    await stream(res, (events) => answer(services, turn, events));
  });
}
