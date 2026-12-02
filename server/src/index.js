import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
const { default: app } = await import("./app.js");
const port = process.env.PORT || 4000;
const mongoUri = process.env.MONGODB_URI;

if (!mongoUri || !process.env.JWT_SECRET) {
  console.error("MONGODB_URI and JWT_SECRET must be set.");
  process.exit(1);
}

try {
  await mongoose.connect(mongoUri);
  app.listen(port, () => console.log(`Tutoring API listening on http://localhost:${port}`));
} catch (error) {
  console.error("Could not connect to MongoDB:", error);
  process.exit(1);
}
