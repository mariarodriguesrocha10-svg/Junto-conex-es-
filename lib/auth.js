import crypto from "crypto";
import { cookies } from "next/headers";
import { getSetting, setSetting } from "./db";

async function secret() {
  let s = await getSetting("session_secret");
  if (!s) {
    s = crypto.randomBytes(32).toString("hex");
    await setSetting("session_secret", s);
  }
  return s;
}

function sign(value, key) {
  return crypto.createHmac("sha256", key).update(value).digest("hex");
}

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const h = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `${salt}:${h}`;
}

export function checkPassword(pw, stored) {
  if (!stored) return false;
  const [salt, h] = stored.split(":");
  const test = crypto.scryptSync(pw, salt, 64);
  const ref = Buffer.from(h, "hex");
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}

const COOKIE = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 180 };

export async function setSession(name, value) {
  const key = await secret();
  (await cookies()).set(name, `${value}.${sign(`${name}:${value}`, key)}`, COOKIE);
}

export async function readSession(name) {
  const raw = (await cookies()).get(name)?.value;
  if (!raw) return null;
  const i = raw.lastIndexOf(".");
  const value = raw.slice(0, i);
  const mac = raw.slice(i + 1);
  const key = await secret();
  const good = sign(`${name}:${value}`, key);
  if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  return value;
}

export async function clearSession(name) {
  (await cookies()).delete(name);
}

export function newCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let c = "";
  for (let i = 0; i < 6; i++) c += alphabet[crypto.randomInt(alphabet.length)];
  return `JUNTO-${c}`;
}
