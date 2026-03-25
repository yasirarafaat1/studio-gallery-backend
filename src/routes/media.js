const express = require("express");
const multer = require("multer");
const Media = require("../models/Media");
const User = require("../models/User");
const { cloudinary } = require("../config/cloudinary");
const { requireAuth, requireRole, requireClientApproved } = require("../middleware/auth");
const { sendGalleryAccessEmail } = require("../utils/email");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
});

const uploadBufferToCloudinary = (buffer, options) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error) return reject(error);
      return resolve(result);
    });
    stream.end(buffer);
  });

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const findCoverForTitle = async (title) => {
  const regex = new RegExp(`^${escapeRegex(title)}$`, "i");
  return Media.findOne({ title: regex, isCover: true });
};

router.get("/", requireAuth, requireClientApproved, async (req, res, next) => {
  try {
    const filter = req.user.role === "admin" ? {} : { allowedUsers: req.user._id };
    const query = Media.find(filter).sort({ createdAt: -1 });
    if (req.user.role === "admin") {
      query.populate("allowedUsers", "email");
    }
    const items = await query;
    return res.json({ items });
  } catch (error) {
    return next(error);
  }
});

router.get("/:id", requireAuth, requireClientApproved, async (req, res, next) => {
  try {
    const media = await Media.findById(req.params.id);
    if (!media) {
      return res.status(404).json({ message: "Media not found" });
    }

    if (req.user.role !== "admin") {
      const allowed = media.allowedUsers.some((id) => id.toString() === req.user._id.toString());
      if (!allowed) {
        return res.status(403).json({ message: "Access denied" });
      }
    }

    return res.json({ item: media });
  } catch (error) {
    return next(error);
  }
});

router.patch("/bulk", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { ids, title, description } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Ids array is required" });
    }

    const updates = {};
    if (typeof title === "string") updates.title = title;
    if (typeof description === "string") updates.description = description;

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No updates provided" });
    }

    await Media.updateMany({ _id: { $in: ids } }, { $set: updates });
    const items = await Media.find({ _id: { $in: ids } });

    return res.json({ items });
  } catch (error) {
    return next(error);
  }
});

router.post("/bulk-delete", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Ids array is required" });
    }

    const items = await Media.find({ _id: { $in: ids } });
    await Promise.all(
      items.map(async (item) => {
        try {
          await cloudinary.uploader.destroy(item.publicId, {
            resource_type: item.resourceType || "image",
          });
        } catch (error) {
          return null;
        }
        return null;
      })
    );

    await Media.deleteMany({ _id: { $in: ids } });
    return res.json({ message: "Deleted", ids });
  } catch (error) {
    return next(error);
  }
});

router.post("/set-cover", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { ids, coverId } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Ids array is required" });
    }
    if (!coverId) {
      return res.status(400).json({ message: "coverId is required" });
    }

    await Media.updateMany({ _id: { $in: ids } }, { $set: { isCover: false } });
    await Media.updateOne({ _id: coverId }, { $set: { isCover: true } });

    return res.json({ message: "Cover updated", coverId });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { title, description } = req.body;
    const media = await Media.findByIdAndUpdate(
      req.params.id,
      { title, description },
      { new: true }
    );

    if (!media) {
      return res.status(404).json({ message: "Media not found" });
    }

    return res.json({ item: media });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:id", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const media = await Media.findById(req.params.id);
    if (!media) {
      return res.status(404).json({ message: "Media not found" });
    }

    try {
      await cloudinary.uploader.destroy(media.publicId, {
        resource_type: media.resourceType || "image",
      });
    } catch (error) {
      // ignore cloudinary errors
    }

    await Media.deleteOne({ _id: media._id });

    if (media.isCover && media.title) {
      const regex = new RegExp(`^${escapeRegex(media.title)}$`, "i");
      const replacement = await Media.findOne({ title: regex });
      if (replacement) {
        replacement.isCover = true;
        await replacement.save();
      }
    }

    return res.json({ message: "Deleted", id: media._id });
  } catch (error) {
    return next(error);
  }
});

router.post(
  "/upload",
  requireAuth,
  requireRole("admin"),
  upload.fields([
    { name: "file", maxCount: 1 },
    { name: "files", maxCount: 30 },
  ]),
  async (req, res, next) => {
    try {
      const files = [];
      const fileFields = req.files || {};
      if (fileFields.file) {
        files.push(...fileFields.file);
      }
      if (fileFields.files) {
        files.push(...fileFields.files);
      }

      if (files.length === 0) {
        return res.status(400).json({ message: "At least one file is required" });
      }

      const folder = process.env.CLOUDINARY_FOLDER || "studio-gallery";
      const uploads = await Promise.all(
        files.map(async (file) => {
          const result = await uploadBufferToCloudinary(file.buffer, {
            resource_type: "auto",
            folder,
          });
          return { result, file };
        })
      );

      const docs = uploads.map(({ result, file }) => ({
        title: req.body.title || file.originalname,
        description: req.body.description,
        resourceType: result.resource_type,
        publicId: result.public_id,
        secureUrl: result.secure_url,
        format: result.format,
        bytes: result.bytes,
        width: result.width,
        height: result.height,
        duration: result.duration,
        folder,
        createdBy: req.user._id,
        isCover: false,
      }));

      const created = await Media.insertMany(docs);

      const byTitle = new Map();
      created.forEach((item) => {
        const key = (item.title || "").toLowerCase();
        if (!byTitle.has(key)) byTitle.set(key, []);
        byTitle.get(key).push(item);
      });

      for (const items of byTitle.values()) {
        const title = items[0].title || "";
        if (!title) continue;
        const existingCover = await findCoverForTitle(title);
        if (!existingCover) {
          const coverCandidate = items.find((item) => item.resourceType !== "video") || items[0];
          await Media.updateOne({ _id: coverCandidate._id }, { $set: { isCover: true } });
        }
      }

      return res.status(201).json({ items: created, item: created[0] });
    } catch (error) {
      return next(error);
    }
  }
);

router.post("/bulk-allow", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { ids, emails, title } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Ids array is required" });
    }
    if (!Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ message: "Emails array is required" });
    }
    if (emails.length !== 1) {
      return res.status(400).json({ message: "Only one email at a time" });
    }

    const normalized = emails.map((email) => email.toLowerCase());
    const users = await User.find({ email: { $in: normalized }, role: "client" });
    const foundEmails = new Set(users.map((u) => u.email));
    const missing = normalized.filter((email) => !foundEmails.has(email));

    await Media.updateMany(
      { _id: { $in: ids } },
      { $addToSet: { allowedUsers: { $each: users.map((u) => u._id) } } }
    );

    const emailFailures = [];
    const galleryTitle = typeof title === "string" && title ? title : "Gallery";

    await Promise.all(
      users.map(async (user) => {
        try {
          await sendGalleryAccessEmail({
            to: user.email,
            name: user.name,
            media: { _id: ids[0], title: galleryTitle },
          });
        } catch (err) {
          emailFailures.push({ email: user.email, error: err.message });
        }
      })
    );

    return res.json({ missingEmails: missing, emailFailures });
  } catch (error) {
    return next(error);
  }
});

router.post("/bulk-remove", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { ids, emails } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: "Ids array is required" });
    }
    if (!Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ message: "Emails array is required" });
    }
    if (emails.length !== 1) {
      return res.status(400).json({ message: "Only one email at a time" });
    }

    const normalized = emails.map((email) => email.toLowerCase());
    const users = await User.find({ email: { $in: normalized }, role: "client" });
    const foundEmails = new Set(users.map((u) => u.email));
    const missing = normalized.filter((email) => !foundEmails.has(email));

    if (users.length > 0) {
      await Media.updateMany(
        { _id: { $in: ids } },
        { $pull: { allowedUsers: { $in: users.map((u) => u._id) } } }
      );
    }

    return res.json({ removed: users.map((u) => u.email), missingEmails: missing });
  } catch (error) {
    return next(error);
  }
});

router.post("/favorite", requireAuth, requireClientApproved, async (req, res, next) => {
  try {
    const { id, favorite } = req.body;
    if (!id) {
      return res.status(400).json({ message: "Media id is required" });
    }

    const media = await Media.findById(id);
    if (!media) {
      return res.status(404).json({ message: "Media not found" });
    }

    if (req.user.role !== "admin") {
      const allowed = media.allowedUsers.some((allowedId) => allowedId.toString() === req.user._id.toString());
      if (!allowed) {
        return res.status(403).json({ message: "Access denied" });
      }
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }

    const exists = (user.favorites || []).some((fav) => fav.toString() === media._id.toString());
    const shouldFavorite = typeof favorite === "boolean" ? favorite : !exists;

    if (shouldFavorite) {
      await User.updateOne({ _id: user._id }, { $addToSet: { favorites: media._id } });
    } else {
      await User.updateOne({ _id: user._id }, { $pull: { favorites: media._id } });
    }

    return res.json({ favorite: shouldFavorite, id: media._id });
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/allow", requireAuth, requireRole("admin"), async (req, res, next) => {
  try {
    const { emails } = req.body;
    if (!Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ message: "Emails array is required" });
    }
    if (emails.length !== 1) {
      return res.status(400).json({ message: "Only one email at a time" });
    }

    const normalized = emails.map((email) => email.toLowerCase());
    const users = await User.find({ email: { $in: normalized }, role: "client" });
    const foundEmails = new Set(users.map((u) => u.email));
    const missing = normalized.filter((email) => !foundEmails.has(email));

    const existingMedia = await Media.findById(req.params.id);
    if (!existingMedia) {
      return res.status(404).json({ message: "Media not found" });
    }

    const existingIds = new Set(existingMedia.allowedUsers.map((id) => id.toString()));
    const newUsers = users.filter((user) => !existingIds.has(user._id.toString()));

    const media = await Media.findByIdAndUpdate(
      req.params.id,
      { $addToSet: { allowedUsers: { $each: users.map((u) => u._id) } } },
      { new: true }
    );

    const emailFailures = [];
    await Promise.all(
      newUsers.map(async (user) => {
        try {
          await sendGalleryAccessEmail({
            to: user.email,
            name: user.name,
            media,
          });
        } catch (err) {
          emailFailures.push({ email: user.email, error: err.message });
        }
      })
    );

    return res.json({ item: media, missingEmails: missing, emailFailures });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;










