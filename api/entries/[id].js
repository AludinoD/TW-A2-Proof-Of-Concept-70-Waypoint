// api/entries/[id].js
import { ObjectId } from "mongodb";
import { getDb } from "../auth/_db.js";
import { getSessionFromRequest } from "../auth/_session.js";

function toUserFilter(userId) {
  if (ObjectId.isValid(userId)) {
    return { $in: [userId, new ObjectId(userId)] };
  }
  return userId;
}

function buildEntryIdFilter(rawId) {
  if (ObjectId.isValid(rawId)) {
    return { $or: [{ _id: new ObjectId(rawId) }, { id: rawId }] };
  }
  return { id: rawId };
}

function serializeEntry(doc) {
  const { _id, userId, ...rest } = doc;
  return {
    id: rest.id || String(_id),
    userId: String(userId),
    ...rest,
  };
}

function parseJsonBody(req) {
  if (typeof req.body === "string") {
    return JSON.parse(req.body || "{}");
  }
  return req.body && typeof req.body === "object" ? req.body : {};
}

export default async function handler(req, res) {
  const session = getSessionFromRequest(req);
  if (!session?.sub) {
    return res.status(401).json({ error: "Authentication required." });
  }

  const rawId = Array.isArray(req.query?.id) ? req.query.id[0] : req.query?.id;
  if (!rawId || typeof rawId !== "string") {
    return res.status(400).json({ error: "Invalid entry ID." });
  }

  const query = {
    ...buildEntryIdFilter(rawId),
    userId: toUserFilter(session.sub),
  };

  try {
    const db = await getDb();
    const entries = db.collection("entries");

    if (req.method === "GET") {
      const doc = await entries.findOne(query);
      if (!doc) return res.status(404).json({ error: "Entry not found." });
      return res.status(200).json({ entry: serializeEntry(doc) });
    }

    if (req.method === "PATCH") {
      let body;
      try {
        body = parseJsonBody(req);
      } catch {
        return res.status(400).json({ error: "Invalid JSON body." });
      }

      const { _id, id, userId, createdAt, ...safeUpdates } = body;

      const result = await entries.findOneAndUpdate(
        query,
        {
          $set: {
            ...safeUpdates,
            updatedAt: new Date().toISOString(),
          },
        },
        { returnDocument: "after" },
      );

      const updated = result?.value ?? result;
      if (!updated) return res.status(404).json({ error: "Entry not found." });
      return res.status(200).json({ entry: serializeEntry(updated) });
    }

    if (req.method === "DELETE") {
      const result = await entries.deleteOne(query);
      if (!result.deletedCount) {
        return res.status(404).json({ error: "Entry not found." });
      }
      return res.status(200).json({ ok: true, id: rawId });
    }

    res.setHeader("Allow", "GET, PATCH, DELETE");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (err) {
    console.error("entries/[id] error:", err);
    return res.status(500).json({ error: "Failed to process journal entry." });
  }
}
