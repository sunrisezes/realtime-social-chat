import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const keyLength = 64;

function deriveKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, (error, key) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt);
  return `scrypt$${salt}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, salt, encodedKey, ...extra] = storedHash.split("$");
  if (
    algorithm !== "scrypt" ||
    !salt ||
    !/^[a-f\d]{32}$/i.test(salt) ||
    !encodedKey ||
    !/^[a-f\d]{128}$/i.test(encodedKey) ||
    extra.length > 0
  ) {
    return false;
  }

  const expected = Buffer.from(encodedKey, "hex");
  const actual = await deriveKey(password, salt);
  return timingSafeEqual(actual, expected);
}
