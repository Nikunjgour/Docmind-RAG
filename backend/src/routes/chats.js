// chats ke URL ko sahi middleware aur controller se jodo.
import { Router } from "express";
import * as chats from "../controllers/chats.js";

const router = Router();
router.get("/", chats.list);
router.post("/", chats.create);
router.delete("/:chatId", chats.remove);
router.get("/:chatId/messages", chats.messages);
router.post("/:chatId/chat", chats.reply);

export default router;
