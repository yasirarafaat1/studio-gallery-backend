const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Admin = require("../models/Admin");
const { generateOtp, hashOtp, verifyOtp } = require("../utils/otp");
const { createAccessToken } = require("../utils/tokens");
const { requireAuth, requireRole } = require("../middleware/auth");
const { sendOtpEmail } = require("../utils/email");

const router = express.Router();

router.post("/admin/login", async (req, res, next) => {
  try {
    const rawEmail = req.body.email;
    const rawUsername = req.body.username;
    const rawPassword = req.body.password;
    const email = typeof rawEmail === "string" ? rawEmail.trim() : "";
    const username = typeof rawUsername === "string" ? rawUsername.trim() : "";
    const password = typeof rawPassword === "string" ? rawPassword.trim() : "";

    if ((!email && !username) || !password) {
      return res.status(400).json({ message: "Email/username and password are required" });
    }

    const identifier = (username || email).toLowerCase();
    const envEmail = (process.env.ADMIN_EMAIL || "").toLowerCase();
    const envUsername = (process.env.ADMIN_USERNAME || "").toLowerCase();
    const fallback = process.env.ADMIN_PASSWORD;

    let admin = await Admin.findOne({
      $or: [{ email: identifier }, { username: identifier }],
    });

    if (!admin) {
      const fallbackOk = fallback ? password === fallback : false;
      const matchesEnv = identifier && (identifier === envEmail || (envUsername && identifier === envUsername));
      if (fallbackOk && envEmail && matchesEnv) {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);
        const fallbackUsername = envEmail.includes("@") ? envEmail.split("@")[0] : envEmail;
        admin = await Admin.create({
          email: envEmail,
          username: (envUsername || fallbackUsername).toLowerCase(),
          passwordHash,
          role: "admin",
        });
      } else {
        return res.status(401).json({ message: "Invalid credentials" });
      }
    }

    if (!admin.passwordHash) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(password, admin.passwordHash);
    const fallbackOk = fallback ? password === fallback : false;

    if (!ok && !fallbackOk) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = createAccessToken(admin);
    return res.json({
      token,
      user: { id: admin._id, email: admin.email, username: admin.username, role: admin.role },
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/admin/change-password", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const currentPassword = typeof req.body.currentPassword === "string" ? req.body.currentPassword.trim() : "";
    const newPassword = typeof req.body.newPassword === "string" ? req.body.newPassword.trim() : "";
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: "Current and new password are required" });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: "New password min 6 chars" });
    }

    const admin = await Admin.findById(req.user._id);
    if (!admin || !admin.passwordHash) {
      return res.status(401).json({ message: "Invalid admin" });
    }

    const ok = await bcrypt.compare(currentPassword, admin.passwordHash);
    const fallback = process.env.ADMIN_PASSWORD;
    const fallbackOk = fallback ? currentPassword === fallback : false;

    if (!ok && !fallbackOk) {
      return res.status(400).json({ message: "Current password is wrong" });
    }

    const salt = await bcrypt.genSalt(10);
    admin.passwordHash = await bcrypt.hash(newPassword, salt);
    await admin.save();

    return res.json({ message: "Password updated" });
  } catch (error) {
    return next(error);
  }
});

router.post("/logout", requireAuth, async (req, res) => {
  return res.json({ message: "Logged out" });
});

router.post("/client/request-otp", async (req, res, next) => {
  try {
    const rawEmail = req.body.email;
    const email = typeof rawEmail === "string" ? rawEmail.trim() : "";
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = email.toLowerCase();
    let user = await User.findOne({ email: normalizedEmail, role: "client" });

    if (!user) {
      user = await User.create({
        email: normalizedEmail,
        role: "client",
        approved: false,
      });
    }

    const otp = generateOtp();
    user.otpHash = await hashOtp(otp);
    const minutes = Number(process.env.CLIENT_OTP_MINUTES || 10);
    user.otpExpiresAt = new Date(Date.now() + minutes * 60 * 1000);
    await user.save();

    await sendOtpEmail({ to: user.email, otp, minutes });

    return res.json({ message: "OTP sent" });
  } catch (error) {
    return next(error);
  }
});

router.post("/client/verify-otp", async (req, res, next) => {
  try {
    const rawEmail = req.body.email;
    const rawOtp = req.body.otp;
    const email = typeof rawEmail === "string" ? rawEmail.trim() : "";
    const otp = typeof rawOtp === "string" ? rawOtp.trim() : "";

    if (!email || !otp) {
      return res.status(400).json({ message: "Email and OTP are required" });
    }

    const user = await User.findOne({ email: email.toLowerCase(), role: "client" });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (!user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      return res.status(400).json({ message: "OTP expired" });
    }

    const ok = await verifyOtp(otp, user.otpHash);
    if (!ok) {
      return res.status(400).json({ message: "Invalid OTP" });
    }

    user.otpHash = undefined;
    user.otpExpiresAt = undefined;
    if (!user.approved) {
      user.approved = true;
    }
    await user.save();

    const token = createAccessToken(user);
    return res.json({ token, user: { id: user._id, email: user.email, role: user.role, approved: user.approved } });
  } catch (error) {
    return next(error);
  }
});

router.get("/me", requireAuth, async (req, res) => {
  return res.json({ user: req.user });
});

module.exports = router;
