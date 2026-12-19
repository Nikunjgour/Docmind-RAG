// Chat ke HTTP parameters padho aur service se access check karwao.
import { withChat } from "../services/chats.js";

// Request se owner, chat ID aur revision lekar protected kaam ka result do.
export function accessChat(req, work) {
  const revision = req.get("X-Document-Revision");
  return withChat(req.app.locals, req.userId, req.params.chatId, revision, work);
}
