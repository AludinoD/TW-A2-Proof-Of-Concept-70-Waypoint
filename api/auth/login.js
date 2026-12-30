// api/auth/login.js
import { getDb } from "./_db.js";
import {
  verifyPassword,
  signSessionToken,
  setSessionCookie,
  publicUser,
} from "./_session.js";

export default async function handler(req, res) {
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed." });

  try {
    const { email = "", password = "" } = req.body || {};
    const cleanEmail = String(email).trim().toLowerCase();

    const db = await getDb();
    const userDoc = await db.collection("users").findOne({ email: cleanEmail });
    if (!userDoc || !verifyPassword(String(password), userDoc.passwordHash)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const user = publicUser(userDoc);
    const token = signSessionToken({ userId: user.id, email: user.email });
    setSessionCookie(res, token);
    return res.status(200).json({ user, token });
  } catch (err) {
    console.error("login error:", err);
    return res.status(500).json({ error: "Could not sign in." });
  }
}
