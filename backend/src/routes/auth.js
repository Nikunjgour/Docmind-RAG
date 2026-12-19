// auth ke URL ko sahi middleware aur controller se jodo.
import { Router } from "express";
import * as auth from "../controllers/auth.js";
import { requireUser } from "../middleware/auth.js";

const router = Router();
router.post("/signup", auth.signup);
router.post("/login", auth.login);
router.get("/me", requireUser, auth.me);

export default router;
