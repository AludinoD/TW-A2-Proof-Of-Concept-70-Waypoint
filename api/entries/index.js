import crypto from "node:crypto";
import { getDb } from "../_db.js";

function serialize(doc) {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: rest.id || String(_id), ...rest };
}

export default async function handler(req, res) {
  try {
    const db = await getDb();
    const collection = db.collection("entries");

    if (req.method === "GET") {
      const docs = await collection
        .find({})
        .sort({ date: -1, _id: -1 })
        .toArray();
      return res.status(200).json({ entries: docs.map(serialize) });
    }

    if (req.method === "POST") {
      const body =
        typeof req.body === "string"
          ? JSON.parse(req.body || "{}")
          : req.body || {};
      const title = String(body.title || "").trim();
      if (!title) return res.status(400).json({ error: "Title is required" });

      const entry = {
        id: String(body.id || crypto.randomUUID()),
        title,
        location: String(body.location || "").trim(),
        country: String(body.country || "").trim(),
        category: String(body.category || "").trim(),
        date: String(body.date || new Date().toISOString().slice(0, 10)),
        coords: String(body.coords || "").trim(),
        excerpt: String(body.excerpt || "").trim(),
        photo: String(body.photo || "").trim(),
        alt: String(body.alt || title).trim(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await collection.insertOne(entry);
      return res.status(201).json({ entry });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error("GET/POST /api/entries failed:", err);
    return res.status(500).json({ error: "Database error" });
  }
}
