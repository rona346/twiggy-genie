import crypto from "node:crypto";

const SCRYPT_KEY_LENGTH = 64;

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function generateConfirmationId(): string {
  return `cfm_${crypto.randomBytes(24).toString("base64url")}`;
}

export function generateHighValueReconfirmationId(): string {
  return `hvr_${crypto.randomBytes(24).toString("base64url")}`;
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuffer = Buffer.from(keyHex, "hex");
  const derivedBuffer = crypto.scryptSync(password, salt, keyBuffer.length);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

export interface CartSnapshotItem {
  dish_id: string;
  dish_name: string;
  quantity: number;
  unit_price: number;
}

export interface CartSnapshot {
  restaurant_id: string;
  items: CartSnapshotItem[];
  total_amount: number;
  delivery_address: string | null;
}

export function computeCartHash(snapshot: CartSnapshot): string {
  const canonical: CartSnapshot = {
    restaurant_id: snapshot.restaurant_id,
    items: [...snapshot.items].sort((a, b) => a.dish_id.localeCompare(b.dish_id)),
    total_amount: snapshot.total_amount,
    delivery_address: snapshot.delivery_address,
  };
  return crypto.createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");
}
