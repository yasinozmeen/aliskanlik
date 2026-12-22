/* Gizli anahtarlar ortam değişkeninde değil, salt okunur bağlanan bir klasörde
   dosya olarak durur (SECRETS_DIR, üretimde /secrets). Her istekte yeniden
   okunur: dosya değişince ya da silinince yeniden yayın gerekmeden geçerli olur.
   Dosya yoksa, boşsa ya da kısaysa HİÇBİR istek kabul edilmez. */
import { createHash, timingSafeEqual } from "crypto";
import fs from "fs";
import path from "path";

export type SecretName = "telegram-webhook" | "mcp-anahtar" | "widget-anahtar";

const MIN_LENGTH = 32;

function readSecret(name: SecretName): string | null {
  const dir = process.env.SECRETS_DIR;
  if (!dir) return null;
  try {
    const value = fs.readFileSync(path.join(dir, name), "utf8").trim();
    return value.length >= MIN_LENGTH ? value : null;
  } catch {
    return null;
  }
}

/** Gelen değeri dosyadaki anahtarla zamanlama-güvenli karşılaştırır. */
export function secretMatches(name: SecretName, given: string | null | undefined): boolean {
  const expected = readSecret(name);
  if (!expected || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
