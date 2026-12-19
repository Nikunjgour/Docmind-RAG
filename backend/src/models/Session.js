// Har chat ki current conversation ka model.
import mongoose from "mongoose";

const Session = mongoose.model(
  "Session",
  new mongoose.Schema({
    _id: String,
    messages: [
      {
        _id: false,
        role: String,
        text: String,
        mode: String,
        toolsUsed: { type: [String], default: undefined },
        sources: { type: [mongoose.Schema.Types.Mixed], default: undefined },
      },
    ],
  }),
);

export default Session;
