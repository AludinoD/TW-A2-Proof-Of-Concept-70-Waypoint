// api/auth/session.js
import { ObjectId } from "mongodb";
import { getDb } from "./_db.js";
import { getSessionFromRequest, publicUser } from "./_session.js";

export default async function handler(req, res) {
  if (req.method !== "GET")
    return res.status(405).json({ error: "Method not allowed." });

  const session = getSessionFromRequest(req);
  if (!session?.sub) {
    return res.status(401).json({ error: "Not authenticated." });
  }

  try {
    const db = await getDb();
    const userDoc = await db
      .collection("users")
      .findOne({ _id: new ObjectId(session.sub) });
    if (!userDoc) return res.status(401).json({ error: "Session invalid." });
    return res.status(200).json({ user: publicUser(userDoc) });
  } catch {
    return res.status(401).json({ error: "Session invalid." });
  }
}
