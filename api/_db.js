import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";

function loadEnvLocalFallback() {
  if (process.env.MONGODB_URI) return;
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}

let cachedClient = globalThis.__waypointMongoClient;
let cachedPromise = globalThis.__waypointMongoPromise;

export async function getDb() {
  loadEnvLocalFallback();
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB || "waypoint";

  if (!uri) {
    throw new Error("Missing MONGODB_URI environment variable");
  }

  if (!cachedClient) {
    if (!cachedPromise) {
      const client = new MongoClient(uri);
      cachedPromise = client.connect().then((connected) => {
        cachedClient = connected;
        globalThis.__waypointMongoClient = connected;
        return connected;
      });
      globalThis.__waypointMongoPromise = cachedPromise;
    }
    await cachedPromise;
  }

  return cachedClient.db(dbName);
}
