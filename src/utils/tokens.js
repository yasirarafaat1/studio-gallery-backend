const jwt = require("jsonwebtoken");

const createAccessToken = (user) => {
  const payload = { sub: user._id.toString(), role: user.role, email: user.email };
  const adminExpiry = process.env.ADMIN_JWT_EXPIRES_IN || "1d";
  const defaultExpiry = process.env.JWT_EXPIRES_IN || "7d";
  const expiresIn = user.role === "admin" ? adminExpiry : defaultExpiry;
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn });
};

module.exports = { createAccessToken };