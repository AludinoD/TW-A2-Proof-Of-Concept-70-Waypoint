// api/auth/google.js
import { getDb } from "./_db.js";
import { signSessionToken, setSessionCookie, publicUser } from "./_session.js";

export default async function handler(req, res) {
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed." });

  try {
    const { credential = "" } = req.body || {};
    if (!credential) {
      return res.status(400).json({ error: "Missing Google credential." });
    }

    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
    );
    if (!verifyRes.ok) {
      return res.status(401).json({ error: "Invalid Google token." });
    }

    const info = await verifyRes.json();
    if (
      process.env.GOOGLE_CLIENT_ID &&
      info.aud !== process.env.GOOGLE_CLIENT_ID
    ) {
      return res.status(401).json({ error: "Google token audience mismatch." });
    }

    const email = String(info.email || "")
      .trim()
      .toLowerCase();
    if (!email || info.email_verified !== "true") {
      return res
        .status(401)
        .json({ error: "Google account email not verified." });
    }

    const db = await getDb();
    const users = db.collection("users");

    await users.updateOne(
      { email },
      {
        $setOnInsert: { createdAt: new Date() },
        $set: {
          name: info.name || email.split("@")[0],
          email,
          googleId: info.sub,
          provider: "google",
        },
      },
      { upsert: true },
    );

    const userDoc = await users.findOne({ email });
    const user = publicUser(userDoc);
    const token = signSessionToken({ userId: user.id, email: user.email });
    setSessionCookie(res, token);
    return res.status(200).json({ user, token });
  } catch (err) {
    console.error("google auth error:", err);
    return res.status(500).json({ error: "Google sign-in failed." });
  }
}
