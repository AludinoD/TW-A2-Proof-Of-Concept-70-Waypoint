import { ObjectId } from "mongodb";
import { getDb } from "./_db.js";
import { getSessionFromRequest, publicUser } from "./_session.js";

const MAX_AVATAR_LEN = 1_700_000; // ~1.2MB image in base64 data URL

export default async function handler(req, res) {
  const session = getSessionFromRequest(req);
  if (!session?.sub || !ObjectId.isValid(session.sub)) {
    return res.status(401).json({ error: "Authentication required." });
  }

  const db = await getDb();
  const users = db.collection("users");
  const filter = { _id: new ObjectId(session.sub) };

  if (req.method === "GET") {
    const doc = await users.findOne(filter);
    if (!doc) return res.status(404).json({ error: "User not found." });
    return res.status(200).json({ user: publicUser(doc) });
  }

  if (req.method !== "PATCH") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};
    const updates = { updatedAt: new Date() };

    if (typeof body.name === "string") {
      const cleanName = body.name.trim();
      if (cleanName.length < 2) {
        return res
          .status(400)
          .json({ error: "Name must be at least 2 characters." });
      }
      updates.name = cleanName;
    }

    if (typeof body.email === "string") {
      const cleanEmail = body.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ error: "Enter a valid email address." });
      }
      const conflict = await users.findOne({
        email: cleanEmail,
        _id: { $ne: filter._id },
      });
      if (conflict) {
        return res.status(409).json({ error: "That email is already in use." });
      }
      updates.email = cleanEmail;
    }

    if (typeof body.bio === "string") {
      updates.bio = body.bio.trim().slice(0, 500);
    }

    if (typeof body.avatarDataUrl === "string") {
      if (body.avatarDataUrl && !body.avatarDataUrl.startsWith("data:image/")) {
        return res.status(400).json({ error: "Invalid avatar image." });
      }
      if (body.avatarDataUrl.length > MAX_AVATAR_LEN) {
        return res.status(413).json({ error: "Profile photo is too large." });
      }
      updates.avatarDataUrl = body.avatarDataUrl;
    }

    if (body.preferences && typeof body.preferences === "object") {
      const p = body.preferences;
      updates.preferences = {
        homeBase: String(p.homeBase || "")
          .trim()
          .slice(0, 120),
        defaultCountry: String(p.defaultCountry || "")
          .trim()
          .slice(0, 120),
        dateFormat: ["iso", "dmy", "mdy"].includes(p.dateFormat)
          ? p.dateFormat
          : "iso",
        theme: ["light", "dark"].includes(p.theme) ? p.theme : "light",
        precision: ["2", "4"].includes(String(p.precision))
          ? String(p.precision)
          : "2",
      };
    }

    const result = await users.findOneAndUpdate(
      filter,
      { $set: updates },
      { returnDocument: "after" },
    );
    const updated = result?.value ?? result;
    if (!updated) return res.status(404).json({ error: "User not found." });

    return res.status(200).json({ user: publicUser(updated) });
  } catch (err) {
    console.error("profile patch error:", err);
    return res.status(500).json({ error: "Failed to save settings." });
  }
}
