// documents ke URL ko sahi middleware aur controller se jodo.
import { Router } from "express";
import * as documents from "../controllers/documents.js";
import { readFile } from "../middleware/upload.js";

const router = Router();
router.post("/:chatId/upload", readFile, documents.upload);
router.delete("/:chatId/document", documents.removeDocument);

export default router;
