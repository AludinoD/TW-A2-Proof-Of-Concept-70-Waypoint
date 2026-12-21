import { getDb } from "../_db.js";

function serialize(doc) {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: rest.id || String(_id), ...rest };
}

export default async function handler(req, res) {
  const { id } = req.query;
  if (!id || typeof id !== "string") {
    return res.status(400).json({ error: "Entry id is required" });
  }

  try {
    const db = await getDb();
    const collection = db.collection("entries");

    if (req.method === "PATCH") {
      const body =
        typeof req.body === "string"
          ? JSON.parse(req.body || "{}")
          : req.body || {};
      const allowed = [
        "title",
        "location",
        "country",
        "category",
        "date",
        "coords",
        "excerpt",
        "photo",
        "alt",
      ];
      const updates = { updatedAt: new Date().toISOString() };
      for (const key of allowed) {
        if (key in body && body[key] !== undefined)
          updates[key] = String(body[key]).trim();
      }

      const result = await collection.findOneAndUpdate(
        { id },
        { $set: updates },
        { returnDocument: "after" },
      );
      if (!result) return res.status(404).json({ error: "Entry not found" });
      return res.status(200).json({ entry: serialize(result) });
    }

    if (req.method === "DELETE") {
      const result = await collection.deleteOne({ id });
      if (result.deletedCount === 0)
        return res.status(404).json({ error: "Entry not found" });
      return res.status(200).json({ ok: true, id });
    }

    res.setHeader("Allow", "PATCH, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("PATCH/DELETE /api/entries/[id] failed:", err);
    return res.status(500).json({ error: "Database error" });
  }
}
