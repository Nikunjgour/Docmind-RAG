// admin ke URL ko sahi middleware aur controller se jodo.
import { Router } from "express";
import * as admin from "../controllers/admin.js";
import { checkAdmin, requireAdmin } from "../middleware/requireAdmin.js";

const router = Router();
router.use(checkAdmin);
router.post("/auth/login", admin.login);

// Login ke baad har private route par admin token zaroori hai.
router.use(requireAdmin);
router.get("/stats", admin.stats);
router.get("/system", admin.system);
router.get("/logs", admin.logs);
router.get("/users", admin.users);
router.get("/users/:id", admin.user);
router.patch("/users/:id/block", admin.block);
router.patch("/users/:id/unblock", admin.unblock);
router.post("/users/:id/reset-password", admin.reset);
router.delete("/users/:id", admin.deleteUser);
router.get("/chats", admin.chats);
router.get("/chats/:chatId/messages", admin.messages);
router.delete("/chats/:chatId", admin.deleteChat);

export default router;
