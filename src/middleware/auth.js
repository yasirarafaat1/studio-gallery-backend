const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Admin = require("../models/Admin");

const requireAuth = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
      return res.status(401).json({ message: "Missing auth token" });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    let user = null;

    if (payload.role === "admin") {
      user = await Admin.findById(payload.sub).select("-passwordHash");
    } else {
      user = await User.findById(payload.sub).select("-passwordHash -otpHash");
    }

    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ message: "Invalid auth token" });
  }
};

const requireRole = (role) => (req, res, next) => {
  if (!req.user || req.user.role !== role) {
    return res.status(403).json({ message: "Access denied" });
  }
  return next();
};

const requireClientApproved = (req, res, next) => {
  if (req.user && req.user.role === "client" && !req.user.approved) {
    return res.status(403).json({ message: "Client is not approved" });
  }
  return next();
};

module.exports = { requireAuth, requireRole, requireClientApproved };
