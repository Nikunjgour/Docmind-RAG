// Chat ki file ke numbered pages ka model.
import mongoose from "mongoose";

const Page = mongoose.model(
  "Page",
  new mongoose.Schema({
    chatId: { type: String, index: true },
    page: Number,
    text: String,
    revision: String,
  }),
);

export default Page;
