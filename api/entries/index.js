// api/entries/index.js
import { ObjectId } from "mongodb";
import { getDb } from "../auth/_db.js";
import { getSessionFromRequest } from "../auth/_session.js";

function toUserFilter(userId) {
  if (ObjectId.isValid(userId)) {
    return { $in: [userId, new ObjectId(userId)] };
  }
  return userId;
}

function serializeEntry(doc) {
  const { _id, userId, ...rest } = doc;
  return {
    id: String(_id),
    userId: String(userId),
    ...rest,
  };
}

export default async function handler(req, res) {
  const session = getSessionFromRequest(req);
  if (!session?.sub) {
    return res.status(401).json({ error: "Authentication required." });
  }

  const userFilter = toUserFilter(session.sub);

  try {
    const db = await getDb();
    const entries = db.collection("entries");

    if (req.method === "GET") {
      const docs = await entries
        .find({ userId: userFilter })
        .sort({ createdAt: -1, _id: -1 })
        .toArray();
      return res.status(200).json({ entries: docs.map(serializeEntry) });
    }

    if (req.method === "POST") {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const now = new Date().toISOString();

      // Strip any client-supplied ownership or DB fields
      const { _id, id, userId, ...safePayload } = body;

      const doc = {
        ...safePayload,
        userId: ObjectId.isValid(session.sub)
          ? new ObjectId(session.sub)
          : session.sub,
        createdAt: safePayload.createdAt || now,
        updatedAt: now,
      };

      const result = await entries.insertOne(doc);
      const created = await entries.findOne({
        _id: result.insertedId,
        userId: userFilter,
      });
      return res.status(201).json({
        entry: serializeEntry(created || { ...doc, _id: result.insertedId }),
      });
    }

    return res.status(405).json({ error: "Method not allowed." });
  } catch (err) {
    console.error("entries/index error:", err);
    return res
      .status(500)
      .json({ error: "Failed to process journal entries." });
  }
}
