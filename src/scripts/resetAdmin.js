require("dotenv").config();
const bcrypt = require("bcryptjs");
const { connectDb } = require("../config/db");
const Admin = require("../models/Admin");

const run = async () => {
  const email = (process.env.ADMIN_EMAIL || "").trim();
  const password = (process.env.ADMIN_PASSWORD || "").trim();
  const username = (process.env.ADMIN_USERNAME || "").trim();

  if (!email || !password) {
    console.error("ADMIN_EMAIL and ADMIN_PASSWORD are required");
    process.exit(1);
  }

  await connectDb();

  const normalizedEmail = email.toLowerCase();
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);
  const fallbackUsername = normalizedEmail.includes("@") ? normalizedEmail.split("@")[0] : normalizedEmail;
  const finalUsername = (username || fallbackUsername).toLowerCase();

  const existing = await Admin.findOne({ email: normalizedEmail });

  if (existing) {
    existing.passwordHash = passwordHash;
    if (!existing.username) {
      existing.username = finalUsername;
    }
    await existing.save();
    console.log("Admin updated:", existing.email);
    process.exit(0);
  }

  await Admin.create({
    email: normalizedEmail,
    passwordHash,
    username: finalUsername,
    role: "admin",
  });

  console.log("Admin created:", email);
  process.exit(0);
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
