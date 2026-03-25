const express = require("express");
const User = require("../models/User");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/", async (req, res, next) => {
  try {
    const users = await User.find({ role: "client" })
      .select("-passwordHash -otpHash")
      .sort({ createdAt: -1 });
    return res.json({ users });
  } catch (error) {
    return next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const { email, name, approved } = req.body;
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = email.toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail, role: "client" });
    if (existing) {
      return res.status(409).json({ message: "Email already exists" });
    }

    const user = new User({
      email: normalizedEmail,
      name,
      role: "client",
      approved: Boolean(approved),
    });

    await user.save();
    return res.status(201).json({
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
        approved: user.approved,
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id/approve", async (req, res, next) => {
  try {
    const { approved } = req.body;
    const user = await User.findOneAndUpdate(
      { _id: req.params.id, role: "client" },
      { approved: Boolean(approved) },
      { new: true }
    ).select("-passwordHash -otpHash");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.json({ user });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
