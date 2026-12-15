import dotenv from "dotenv";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import { Session, Tutor, User } from "./models.js";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
const tutors = [
  ["Avery Chen", "Mathematics"], ["Jordan Patel", "Biology"],
  ["Morgan Rivera", "Chemistry"], ["Casey Nguyen", "Physics"],
  ["Riley Brooks", "English"], ["Taylor Kim", "History"],
  ["Jamie Wilson", "Mathematics"], ["Alex Morgan", "Computer Science"],
  ["Quinn Davis", "Biology"], ["Sam Okafor", "Chemistry"]
];

if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI must be set.");

try {
  await mongoose.connect(process.env.MONGODB_URI);
  const unusableDemoPasswordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 12);
  const tutorProfiles = [];

  for (const [index, [name, subject]] of tutors.entries()) {
    const user = await User.findOneAndUpdate(
      { email: `demo.tutor${index + 1}@example.test` },
      { $setOnInsert: { name, email: `demo.tutor${index + 1}@example.test`, passwordHash: unusableDemoPasswordHash, role: "tutor" } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const profile = await Tutor.findOneAndUpdate(
      { userId: user.id },
      { $set: { name, subject, availability: ["Weekday evenings", "Saturday mornings"], hourlyRate: 35000 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    tutorProfiles.push(profile);
  }

  for (const [index, tutor] of tutorProfiles.entries()) {
    const email = `demo.student${index + 1}@example.test`;
    const student = await User.findOneAndUpdate(
      { email },
      { $setOnInsert: { name: `Student ${index + 1}`, email, passwordHash: unusableDemoPasswordHash, role: "student" } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const sessionTime = new Date(Date.UTC(2099, 0, index + 2, 16 + (index % 4), 0, 0));
    await Session.findOneAndUpdate(
      { tutorId: tutor.id, studentId: student.id, sessionTime },
      { $setOnInsert: { tutorId: tutor.id, studentId: student.id, sessionTime, durationMinutes: 60 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  console.log("Seeded 10 tutor profiles and 10 sample sessions.");
} finally {
  await mongoose.disconnect();
}
