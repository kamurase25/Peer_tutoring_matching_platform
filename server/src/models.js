import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, required: true, enum: ["tutor", "student"] }
}, { timestamps: true });

const tutorSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  name: { type: String, required: true, trim: true },
  subject: { type: String, required: true, trim: true, maxlength: 100 },
  availability: { type: [String], default: [] },
  hourlyRate: { type: Number, required: true, min: 1, default: 35000 }
}, { timestamps: true });

const sessionSchema = new mongoose.Schema({
  tutorId: { type: mongoose.Schema.Types.ObjectId, ref: "Tutor", required: true, index: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  sessionTime: { type: Date, required: true },
  durationMinutes: { type: Number, required: true, min: 15, max: 240, default: 60 }
}, { timestamps: true });

export const User = mongoose.model("User", userSchema);
export const Tutor = mongoose.model("Tutor", tutorSchema);
export const Session = mongoose.model("Session", sessionSchema);
