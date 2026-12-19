// Har chat ka owner, title, file aur counters yahaan rakho.
import mongoose from "mongoose";

const Chat = mongoose.model(
  "Chat",
  new mongoose.Schema(
    {
      _id: String,
      chatId: { type: String, index: true },
      userId: { type: String, required: true, index: true },
      title: String,
      messageCount: { type: Number, default: 0 },
      toolCounts: { type: Map, of: Number },
      document: {
        type: { _id: false, name: String, pages: Number, hash: String, revision: String },
        default: null,
      },
    },
    { timestamps: true },
  ),
);

export default Chat;
