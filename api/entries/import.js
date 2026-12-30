import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { getDb } from "../auth/_db.js";
import { getSessionFromRequest } from "../auth/_session.js";

export default async function handler(req, res) {
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed." });

  const session = getSessionFromRequest(req);
  if (!session?.sub) {
    return res.status(401).json({ error: "Authentication required." });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];
    if (!rawEntries.length) {
      return res.status(400).json({ error: "No entries to import." });
    }

    const ownerId = ObjectId.isValid(session.sub)
      ? new ObjectId(session.sub)
      : session.sub;
    const now = new Date().toISOString();

    const docs = rawEntries.slice(0, 500).map((item) => {
      const { _id, id, userId, ...safe } =
        item && typeof item === "object" ? item : {};
      const title = String(safe.title || "Untitled memory").trim();
      return {
        ...safe,
        id: crypto.randomUUID(),
        title,
        userId: ownerId,
        createdAt: safe.createdAt || now,
        updatedAt: now,
      };
    });

    const db = await getDb();
    const result = await db.collection("entries").insertMany(docs);
    return res.status(201).json({ imported: result.insertedCount });
  } catch (err) {
    console.error("entries/import error:", err);
    return res.status(500).json({ error: "Failed to import entries." });
  }
}
