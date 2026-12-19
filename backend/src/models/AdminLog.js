// Admin requests ka audit record yahaan rakho.
import mongoose from "mongoose";

// Admin ka naam ya password store nahi hota. Log mein sirf action ki metadata hai.
const AdminLog = mongoose.model(
  "AdminLog",
  new mongoose.Schema({
    action: String,
    target: String,
    timestamp: { type: Date, index: true },
    ip: String,
  }),
  "adminLogs",
);

export default AdminLog;
