import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { Session, Tutor, User } from "./models.js";

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "20kb" }));
app.use((req, res, next) => {
  if (["POST", "PATCH"].includes(req.method) &&
      (!req.body || typeof req.body !== "object" || Array.isArray(req.body))) {
    return res.status(400).json({ error: "Provide a JSON request body." });
  }
  next();
});

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const validId = (id) => mongoose.isValidObjectId(id);
const jwtSecret = () => {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET must be set.");
  return process.env.JWT_SECRET;
};
const pageParams = (query) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    return null;
  }
  return { page, limit };
};
const authRequired = asyncRoute(async (req, res, next) => {
  const token = req.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: "Sign in to continue." });
  let claims;
  try {
    claims = jwt.verify(token, jwtSecret());
  } catch {
    return res.status(401).json({ error: "Your session is invalid or expired. Please sign in again." });
  }
  const user = await User.findById(claims.sub);
  if (!user) return res.status(401).json({ error: "Your account is no longer available. Please sign in again." });
  req.auth = { sub: user.id, role: user.role };
  next();
});
const allowRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.auth.role)) return res.status(403).json({ error: "Your account role cannot perform this action." });
  next();
};

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/auth/signup", asyncRoute(async (req, res) => {
  const { name, email, password, role } = req.body;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 100 ||
      typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" || password.length < 8 ||
      !["tutor", "student"].includes(role)) {
    return res.status(400).json({ error: "Provide a name, valid email, password (at least 8 characters), and tutor or student role." });
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (await User.exists({ email: normalizedEmail })) return res.status(400).json({ error: "An account with that email already exists." });

  const user = await User.create({
    name: name.trim(), email: normalizedEmail, passwordHash: await bcrypt.hash(password, 12), role
  });
  const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret(), { expiresIn: "7d" });
  res.status(201).json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Email and password are required." });
  }
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash");
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret(), { expiresIn: "7d" });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

app.get("/api/auth/me", authRequired, asyncRoute(async (req, res) => {
  const user = await User.findById(req.auth.sub);
  if (!user) return res.status(404).json({ error: "Account not found." });
  res.json({ id: user.id, name: user.name, email: user.email, role: user.role });
}));

app.get("/api/tutors", asyncRoute(async (req, res) => {
  const pagination = pageParams(req.query);
  if (!pagination) return res.status(400).json({ error: "Page must be positive and limit must be between 1 and 100." });
  const filter = {};
  if (typeof req.query.subject === "string" && req.query.subject.trim()) {
    filter.subject = { $regex: req.query.subject.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  }
  const [items, total] = await Promise.all([
    Tutor.find(filter).sort({ name: 1 }).skip((pagination.page - 1) * pagination.limit).limit(pagination.limit),
    Tutor.countDocuments(filter)
  ]);
  res.json({ items, page: pagination.page, limit: pagination.limit, total, pages: Math.ceil(total / pagination.limit) });
}));

app.get("/api/tutors/matching", asyncRoute(async (req, res) => {
  if (typeof req.query.subject !== "string" || !req.query.subject.trim()) {
    return res.status(400).json({ error: "A subject is required to find matching tutors." });
  }
  const pagination = pageParams(req.query);
  if (!pagination) return res.status(400).json({ error: "Page must be positive and limit must be between 1 and 100." });
  const subject = req.query.subject.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const filter = { subject: { $regex: subject, $options: "i" } };
  const [items, total] = await Promise.all([
    Tutor.find(filter).sort({ name: 1 }).skip((pagination.page - 1) * pagination.limit).limit(pagination.limit),
    Tutor.countDocuments(filter)
  ]);
  res.json({ items, page: pagination.page, limit: pagination.limit, total, pages: Math.ceil(total / pagination.limit) });
}));

app.get("/api/tutors/mine", authRequired, allowRoles("tutor"), asyncRoute(async (req, res) => {
  const profile = await Tutor.findOne({ userId: req.auth.sub });
  res.json({ profile });
}));

app.get("/api/tutors/:id", asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Tutor not found." });
  const tutor = await Tutor.findById(req.params.id);
  if (!tutor) return res.status(404).json({ error: "Tutor not found." });
  res.json(tutor);
}));

app.post("/api/tutors", authRequired, allowRoles("tutor"), asyncRoute(async (req, res) => {
  const { subject, availability = [], hourlyRate = 35000 } = req.body;
  if (typeof subject !== "string" || !subject.trim() || subject.trim().length > 100 ||
      !Array.isArray(availability) || availability.some((item) => typeof item !== "string" || item.length > 100) ||
      !Number.isSafeInteger(hourlyRate) || hourlyRate < 1) {
    return res.status(400).json({ error: "Provide a subject, an array of availability strings, and a positive whole-number hourly rate in FRW." });
  }
  let tutor = await Tutor.findOne({ userId: req.auth.sub });
  if (tutor) return res.status(400).json({ error: "Your tutor profile already exists. Update it instead." });
  const user = await User.findById(req.auth.sub);
  if (!user) return res.status(404).json({ error: "Account not found." });
  tutor = await Tutor.create({ userId: user.id, name: user.name, subject: subject.trim(), availability, hourlyRate });
  res.status(201).json(tutor);
}));

app.patch("/api/tutors/:id", authRequired, allowRoles("tutor"), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Tutor not found." });
  const tutor = await Tutor.findById(req.params.id);
  if (!tutor) return res.status(404).json({ error: "Tutor not found." });
  if (tutor.userId.toString() !== req.auth.sub) return res.status(403).json({ error: "You can only update your own tutor profile." });
  const { subject, availability, hourlyRate } = req.body;
  if (subject !== undefined && (typeof subject !== "string" || !subject.trim() || subject.trim().length > 100)) {
    return res.status(400).json({ error: "Subject must be a non-empty string of at most 100 characters." });
  }
  if (availability !== undefined && (!Array.isArray(availability) || availability.some((item) => typeof item !== "string" || item.length > 100))) {
    return res.status(400).json({ error: "Availability must be an array of strings." });
  }
  if (hourlyRate !== undefined && (!Number.isSafeInteger(hourlyRate) || hourlyRate < 1)) {
    return res.status(400).json({ error: "Hourly rate must be a positive whole number in FRW." });
  }
  if (subject !== undefined) tutor.subject = subject.trim();
  if (availability !== undefined) tutor.availability = availability;
  if (hourlyRate !== undefined) tutor.hourlyRate = hourlyRate;
  await tutor.save();
  res.json(tutor);
}));

app.get("/api/sessions", authRequired, asyncRoute(async (req, res) => {
  const pagination = pageParams(req.query);
  if (!pagination) return res.status(400).json({ error: "Page must be positive and limit must be between 1 and 100." });
  const filter = req.auth.role === "student"
    ? { studentId: req.auth.sub }
    : { tutorId: { $in: (await Tutor.find({ userId: req.auth.sub }).distinct("_id")) } };
  const [items, total] = await Promise.all([
    Session.find(filter).populate("tutorId", "name subject availability").populate("studentId", "name email")
      .sort({ sessionTime: 1 }).skip((pagination.page - 1) * pagination.limit).limit(pagination.limit),
    Session.countDocuments(filter)
  ]);
  res.json({ items, page: pagination.page, limit: pagination.limit, total, pages: Math.ceil(total / pagination.limit) });
}));

app.get("/api/sessions/:id", authRequired, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Session not found." });
  const session = await Session.findById(req.params.id).populate("tutorId", "name subject userId").populate("studentId", "name email");
  if (!session) return res.status(404).json({ error: "Session not found." });
  const isOwner = req.auth.role === "student"
    ? session.studentId.id === req.auth.sub
    : session.tutorId.userId?.toString() === req.auth.sub;
  if (!isOwner) return res.status(403).json({ error: "You cannot view this session." });
  res.json(session);
}));

app.post("/api/sessions", authRequired, allowRoles("student"), asyncRoute(async (req, res) => {
  const { tutorId, sessionTime, durationMinutes = 60 } = req.body;
  const start = new Date(sessionTime);
  if (!validId(tutorId) || typeof sessionTime !== "string" || Number.isNaN(start.getTime()) ||
      !Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 240) {
    return res.status(400).json({ error: "Provide a valid tutorId, sessionTime, and durationMinutes between 15 and 240." });
  }
  if (start <= new Date()) return res.status(400).json({ error: "Choose a session time in the future." });
  const tutor = await Tutor.findById(tutorId);
  if (!tutor) return res.status(404).json({ error: "Tutor not found." });
  const requestedEnd = start.getTime() + durationMinutes * 60_000;
  const existing = await Session.find({ tutorId }).select("sessionTime durationMinutes");
  if (existing.some((session) => {
    const existingStart = session.sessionTime.getTime();
    const existingEnd = existingStart + session.durationMinutes * 60_000;
    return start.getTime() < existingEnd && requestedEnd > existingStart;
  })) {
    return res.status(400).json({ error: "This tutor is already booked during that time. Choose another time." });
  }
  const session = await Session.create({ tutorId, studentId: req.auth.sub, sessionTime: start, durationMinutes });
  res.status(201).json(session);
}));

app.delete("/api/sessions/:id", authRequired, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Session not found." });
  const session = await Session.findById(req.params.id);
  if (!session) return res.status(404).json({ error: "Session not found." });
  const tutor = await Tutor.findById(session.tutorId).select("userId");
  const isOwner = req.auth.role === "student"
    ? session.studentId.toString() === req.auth.sub
    : tutor?.userId.toString() === req.auth.sub;
  if (!isOwner) return res.status(403).json({ error: "You cannot cancel this session." });
  await session.deleteOne();
  res.status(204).end();
}));

app.get("/api/analytics/sessions-per-subject", asyncRoute(async (_req, res) => {
  const results = await Session.aggregate([
    { $lookup: { from: Tutor.collection.name, localField: "tutorId", foreignField: "_id", as: "tutor" } },
    { $unwind: "$tutor" },
    { $group: { _id: "$tutor.subject", sessions: { $sum: 1 } } },
    { $project: { _id: 0, subject: "$_id", sessions: 1 } },
    { $sort: { subject: 1 } }
  ]);
  res.json(results);
}));

app.use((err, _req, res, _next) => {
  if (err instanceof SyntaxError && err.status === 400) {
    return res.status(400).json({ error: "Request body must contain valid JSON." });
  }
  if (err?.code === 11000) return res.status(400).json({ error: "This record already exists." });
  if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: "The submitted data is invalid." });
  }
  console.error(err);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

export default app;
