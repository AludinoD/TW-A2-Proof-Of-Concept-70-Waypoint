// api/auth/_db.js
import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";

let clientPromise;

function loadEnvLocalFallback() {
  if (process.env.MONGODB_URI) return;

  const candidates = [
    path.resolve(process.cwd(), ".env.local"),
    path.resolve(process.cwd(), ".env"),
  ];

  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
    if (process.env.MONGODB_URI) break;
  }
}

export async function getDb() {
  loadEnvLocalFallback();

  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB || "waypoint";

  if (!uri) {
    throw new Error("Missing MONGODB_URI environment variable.");
  }

  if (!globalThis.__waypointMongoClientPromise) {
    const client = new MongoClient(uri);
    globalThis.__waypointMongoClientPromise = client.connect();
  }
  clientPromise = globalThis.__waypointMongoClientPromise;
  const client = await clientPromise;
  const db = client.db(dbName);

  if (!globalThis.__waypointUsersIndexed) {
    await db.collection("users").createIndex({ email: 1 }, { unique: true });
    globalThis.__waypointUsersIndexed = true;
  }
  return db;
}
