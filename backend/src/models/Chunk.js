// File ke chhote text aur unke vectors ka model.
import mongoose from "mongoose";

// Chat ke ID aur file revision se text aur vectors alag rakho.
const Chunk = mongoose.model(
  "Chunk",
  new mongoose.Schema({
    chatId: { type: String, index: true },
    source: String,
    page: Number,
    content: String,
    embedding: [Number],
    revision: String,
  }),
);

export default Chunk;
