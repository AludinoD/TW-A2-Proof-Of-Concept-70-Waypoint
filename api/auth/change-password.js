import { ObjectId } from "mongodb";
import { getDb } from "./_db.js";
import {
  getSessionFromRequest,
  verifyPassword,
  hashPassword,
} from "./_session.js";

export default async function handler(req, res) {
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed." });

  const session = getSessionFromRequest(req);
  if (!session?.sub || !ObjectId.isValid(session.sub)) {
    return res.status(401).json({ error: "Authentication required." });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");

    if (!currentPassword || newPassword.length < 8) {
      return res
        .status(400)
        .json({ error: "New password must be at least 8 characters." });
    }

    const db = await getDb();
    const users = db.collection("users");
    const userDoc = await users.findOne({ _id: new ObjectId(session.sub) });
    if (!userDoc) return res.status(404).json({ error: "User not found." });

    if (userDoc.provider === "google" && !userDoc.passwordHash) {
      return res
        .status(400)
        .json({
          error:
            "Google sign-in accounts don't have a local password to change.",
        });
    }

    if (!verifyPassword(currentPassword, userDoc.passwordHash)) {
      return res.status(401).json({ error: "Current password is incorrect." });
    }

    await users.updateOne(
      { _id: userDoc._id },
      {
        $set: {
          passwordHash: hashPassword(newPassword),
          updatedAt: new Date(),
        },
      },
    );

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("change-password error:", err);
    return res.status(500).json({ error: "Could not update password." });
  }
}
