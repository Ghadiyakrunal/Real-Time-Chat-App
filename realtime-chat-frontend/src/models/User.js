
import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  username: { type: String, unique: true },
  password: String, // store hashed passwords
});

export default mongoose.models.User || mongoose.model("User", userSchema);
