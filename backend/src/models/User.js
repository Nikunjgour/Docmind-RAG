// User ka profile, login aur access status yahaan store hota hai.
import mongoose from "mongoose";

// Email unique rahegi aur normal queries mein password hash nahi aayega.
const User = mongoose.model(
  "User",
  new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    blocked: { type: Boolean, default: false, index: true },
    lastLoginAt: { type: Date, index: true },
    tokenVersion: { type: Number, default: 0 },
    chatSequence: Number,
    passwordHash: { type: String, required: true, select: false },
    createdAt: { type: Date, default: Date.now, index: true },
  }),
);

export default User;
