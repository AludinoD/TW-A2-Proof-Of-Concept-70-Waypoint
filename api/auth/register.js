// api/auth/register.js
import { getDb } from "./_db.js";
import {
  hashPassword,
  signSessionToken,
  setSessionCookie,
  publicUser,
} from "./_session.js";

export default async function handler(req, res) {
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed." });

  try {
    const { name = "", email = "", password = "" } = req.body || {};
    const cleanName = String(name).trim();
    const cleanEmail = String(email).trim().toLowerCase();

    if (cleanName.length < 2) {
      return res
        .status(400)
        .json({ error: "Name must be at least 2 characters." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (String(password).length < 8) {
      return res
        .status(400)
        .json({ error: "Password must be at least 8 characters." });
    }

    const db = await getDb();
    const users = db.collection("users");
    const existing = await users.findOne({ email: cleanEmail });
    if (existing) {
      return res
        .status(409)
        .json({ error: "An account with that email already exists." });
    }

    const doc = {
      name: cleanName,
      email: cleanEmail,
      passwordHash: hashPassword(String(password)),
      provider: "password",
      createdAt: new Date(),
    };
    const result = await users.insertOne(doc);
    const user = publicUser({ ...doc, _id: result.insertedId });

    const token = signSessionToken({ userId: user.id, email: user.email });
    setSessionCookie(res, token);
    return res.status(201).json({ user, token });
  } catch (err) {
    console.error("register error:", err);
    return res.status(500).json({ error: "Could not create account." });
  }
}
