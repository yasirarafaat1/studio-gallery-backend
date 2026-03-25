const mongoose = require("mongoose");

const mediaSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true },
    description: { type: String, trim: true },
    resourceType: { type: String, enum: ["image", "video", "raw", "auto"], default: "auto" },
    publicId: { type: String, required: true },
    secureUrl: { type: String, required: true },
    format: { type: String },
    bytes: { type: Number },
    width: { type: Number },
    height: { type: Number },
    duration: { type: Number },
    folder: { type: String },
    isCover: { type: Boolean, default: false },
    allowedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

mediaSchema.index({ allowedUsers: 1 });

module.exports = mongoose.model("Media", mediaSchema);