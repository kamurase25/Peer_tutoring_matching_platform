import "dotenv/config";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import app from "../src/app.js";

let mongo;
let studentToken;
let tutorToken;
let tutorId;
let studentId;

async function signup(name, email, role) {
  const response = await request(app).post("/api/auth/signup").send({
    name, email, role, password: "password-123"
  });
  return response.body;
}

before(async () => {
  process.env.JWT_SECRET = "test-secret";
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  const student = await signup("Sam Student", "student@example.test", "student");
  const tutor = await signup("Taylor Tutor", "tutor@example.test", "tutor");
  studentToken = student.token;
  tutorToken = tutor.token;
  studentId = student.user.id;
  const profile = await request(app).post("/api/tutors")
    .set("Authorization", `Bearer ${tutorToken}`)
    .send({ subject: "Mathematics", availability: ["Weekdays"] });
  tutorId = profile.body._id;
  assert.equal(profile.body.hourlyRate, 35000);
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

test("student can book a tutor and read the booking", async () => {
  const response = await request(app).post("/api/sessions")
    .set("Authorization", `Bearer ${studentToken}`)
    .send({ tutorId, sessionTime: "2099-01-01T10:00:00.000Z" });
  assert.equal(response.status, 201);
  assert.equal(response.body.studentId, studentId);
  const list = await request(app).get("/api/sessions").set("Authorization", `Bearer ${studentToken}`);
  assert.equal(list.body.total, 1);
});

test("bad session input returns 400", async () => {
  const response = await request(app).post("/api/sessions")
    .set("Authorization", `Bearer ${studentToken}`)
    .send({ tutorId, sessionTime: "not-a-date" });
  assert.equal(response.status, 400);
});

test("a student cannot create a tutor profile", async () => {
  const response = await request(app).post("/api/tutors")
    .set("Authorization", `Bearer ${studentToken}`)
    .send({ subject: "Physics" });
  assert.equal(response.status, 403);
});

test("a tutor can update their hourly rate in FRW", async () => {
  const response = await request(app).patch(`/api/tutors/${tutorId}`)
    .set("Authorization", `Bearer ${tutorToken}`)
    .send({ hourlyRate: 42000 });
  assert.equal(response.status, 200);
  assert.equal(response.body.hourlyRate, 42000);
});

test("a tutor hourly rate must be a positive whole number", async () => {
  const response = await request(app).patch(`/api/tutors/${tutorId}`)
    .set("Authorization", `Bearer ${tutorToken}`)
    .send({ hourlyRate: 0 });
  assert.equal(response.status, 400);
});

test("a tutor cannot book a session", async () => {
  const response = await request(app).post("/api/sessions")
    .set("Authorization", `Bearer ${tutorToken}`)
    .send({ tutorId, sessionTime: "2099-01-01T10:00:00.000Z" });
  assert.equal(response.status, 403);
});

test("overlapping sessions are rejected with a clear 400 message", async () => {
  const first = await request(app).post("/api/sessions")
    .set("Authorization", `Bearer ${studentToken}`)
    .send({ tutorId, sessionTime: "2099-01-01T10:00:00.000Z", durationMinutes: 60 });
  assert.equal(first.status, 201);
  const second = await request(app).post("/api/sessions")
    .set("Authorization", `Bearer ${studentToken}`)
    .send({ tutorId, sessionTime: "2099-01-01T10:30:00.000Z", durationMinutes: 60 });
  assert.equal(second.status, 400);
  assert.match(second.body.error, /already booked/);
});
