require("dotenv").config();
const bcrypt = require("bcryptjs");
const { connectDb } = require("../config/db");
const Admin = require("../models/Admin");

const run = async () => {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  const username = process.env.ADMIN_USERNAME;

  if (!email || !password) {
    console.error("ADMIN_EMAIL and ADMIN_PASSWORD are required");
    process.exit(1);
  }

  await connectDb();

  const normalizedEmail = email.toLowerCase();
  const existing = await Admin.findOne({ email: normalizedEmail });
  if (existing) {
    console.log("Admin already exists:", existing.email);
    process.exit(0);
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);

  const fallbackUsername = normalizedEmail.includes("@") ? normalizedEmail.split("@")[0] : normalizedEmail;

  await Admin.create({
    email: normalizedEmail,
    passwordHash,
    username: (username || fallbackUsername).toLowerCase(),
    role: "admin",
  });

  console.log("Admin created:", email);
  process.exit(0);
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
