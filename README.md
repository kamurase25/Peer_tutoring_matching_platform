# StudyCircle — peer tutoring

A React + Express + MongoDB peer tutoring platform. The API owns authentication and role checks: passwords are hashed with bcrypt, signed access tokens are verified by Express, and the current user and role are loaded from MongoDB on every protected request. No Supabase or Django service is involved.

MongoDB uses each document's `_id` as its primary key. `Tutor.userId`, `Session.tutorId`, and `Session.studentId` are ObjectId references, required by Mongoose schemas and enforced with `required: true`; they model the requested foreign-key relationships. MongoDB does not enforce relational foreign keys itself.

## Run locally

Requirements: Node.js 18+ and MongoDB running locally (or a MongoDB connection string).

1. Copy `server/.env.example` to `server/.env` and set a private `JWT_SECRET` and your `MONGODB_URI`.
2. From the project root, run `npm install`.
3. Run `npm run dev` to start the API at `http://localhost:4000` and React at `http://localhost:5173`.
4. Open `http://localhost:5173`.

Set `VITE_API_URL` in `client/.env` if the API is hosted somewhere other than `http://localhost:4000/api`. Set `CLIENT_ORIGIN` on the API to the frontend origin.

To insert 10 sample tutor profiles and 10 sample sessions, run `npm run seed -w server` after configuring the API environment. Seeded demo accounts have random, unusable password hashes; create a normal account to book a sample tutor.

## API

All JSON request bodies use `Content-Type: application/json`. Sign up and log in return `{ "token": "...", "user": { ... } }`. Send the token on protected routes as `Authorization: Bearer <token>`. Signup roles are `student` or `tutor`. Pagination uses `?page=1&limit=10` (maximum limit 100).

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/signup` | Public | Create an account and return an access token |
| POST | `/api/auth/login` | Public | Authenticate and return an access token |
| GET | `/api/auth/me` | Signed in | Read the current user |
| GET | `/api/tutors` | Public | List tutors; optional `?subject=math` and pagination |
| GET | `/api/tutors/matching?subject=math` | Public | Find tutors by subject and paginate |
| GET | `/api/tutors/:id` | Public | Tutor detail |
| POST | `/api/tutors` | Tutor | Create your tutor profile |
| PATCH | `/api/tutors/:id` | Profile owner (tutor) | Update subject or availability |
| GET | `/api/sessions` | Signed in | Paginated sessions belonging to the current user |
| GET | `/api/sessions/:id` | Session owner | Read a session |
| POST | `/api/sessions` | Student | Book a tutor; overlapping times are rejected |
| DELETE | `/api/sessions/:id` | Session owner | Cancel a booking |
| GET | `/api/analytics/sessions-per-subject` | Public | Session totals grouped by tutor subject |

Bad request input returns `400`, absent tutor/session/account records return `404`, missing/invalid authentication returns `401`, and role/ownership violations return `403`. A session defaults to 60 minutes and accepts durations from 15 to 240 minutes. Time values must be future ISO date strings.

## curl walkthrough

Create a student and save the returned token:

```sh
curl -X POST http://localhost:4000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Sam Student","email":"sam@example.com","password":"study-pass-123","role":"student"}'
```

Create a tutor account, then use its token to publish a profile:

```sh
curl -X POST http://localhost:4000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Taylor Tutor","email":"taylor@example.com","password":"study-pass-123","role":"tutor"}'

curl -X POST http://localhost:4000/api/tutors \
  -H "Authorization: Bearer TUTOR_TOKEN" -H "Content-Type: application/json" \
  -d '{"subject":"Mathematics","availability":["Weekday evenings","Saturday mornings"]}'
```

Search and book using the student token. Replace `TUTOR_ID` with the profile `_id`, and use a future ISO timestamp:

```sh
curl "http://localhost:4000/api/tutors/matching?subject=math&page=1&limit=10"

curl -X POST http://localhost:4000/api/sessions \
  -H "Authorization: Bearer STUDENT_TOKEN" -H "Content-Type: application/json" \
  -d '{"tutorId":"TUTOR_ID","sessionTime":"2099-01-01T10:00:00.000Z","durationMinutes":60}'
```

Try booking the same tutor at `2099-01-01T10:30:00.000Z`: the API returns `400` with a clear "already booked" message. Bookings that only touch at an endpoint (for example 10:00–11:00 and 11:00–12:00) are allowed.

## Tests

Run the API tests with `npm test`. The five tests cover booking success, invalid input, wrong-role profile creation, wrong-role booking, and overlapping-session rejection. Tests use an in-memory MongoDB instance.

## Learning prompts

- Matching: compare `GET /api/tutors?subject=...` with `GET /api/tutors/matching?subject=...`; inspect analytics at `/api/analytics/sessions-per-subject`.
- Whiteboard flow: React sends a booking request with the student's bearer token → Express verifies the JWT and loads the user's current role from MongoDB → Express checks MongoDB for a tutor and overlapping sessions, then writes the booking → Express returns JSON and React shows success or the server's error message.
- Evidence: browser DevTools Network shows the React request to Express, its bearer token, and response. MongoDB Compass (or Atlas Data Explorer) shows the `users`, `tutors`, and `sessions` collections after a booking.
- Pair swap: follow the local setup and curl walkthrough above on the partner's machine.
- Deployment: deploy the `client` workspace as a static Vite app and `server` as a Node service; configure `VITE_API_URL`, `CLIENT_ORIGIN`, `MONGODB_URI`, and a strong `JWT_SECRET` in the respective environments.
