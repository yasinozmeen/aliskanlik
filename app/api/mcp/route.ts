/* MCP ucu (Streamable HTTP, durumsuz). Yalnız POST; GET ve DELETE'e Next 405 döner.
   İstek, anahtar ve not içeriği hiçbir yerde loglanmaz. */
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp";
import { RateLimiter } from "@/lib/rate-limit";
import { secretMatches } from "@/lib/secret-file";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64 * 1024;

// İki sayaç ayrıdır: başarısız denemeler doğru anahtarı hiçbir zaman kilitlemez.
const accepted = new RateLimiter(60, 1);
const rejected = new RateLimiter(20, 1000);

function errorResponse(status: number, code: number, message: string, headers?: HeadersInit) {
  return Response.json({ jsonrpc: "2.0", error: { code, message }, id: null }, { status, headers });
}

function tooMany(retryAfter: number) {
  return errorResponse(429, -32000, "Çok fazla istek.", { "Retry-After": String(retryAfter) });
}

/** Gövdeyi okur; sınır, bildirilen uzunluktan değil gerçekten okunan bayttan hesaplanır. */
async function readBody(req: Request): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
}

export async function POST(req: Request) {
  // isAuthed bilerek kullanılmaz: oradaki localhost kolaylığı burada açık kapı olur.
  // Anahtar yalnız başlıktan okunur; gövde bundan önce okunmaz.
  const bearer = /^Bearer +(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!secretMatches("mcp-anahtar", bearer)) {
    const ip = (req.headers.get("cf-connecting-ip") ?? "bilinmiyor").slice(0, 64);
    const wait = rejected.hit(ip);
    if (wait !== null) return tooMany(wait);
    return new Response(null, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }

  const wait = accepted.hit("anahtar");
  if (wait !== null) return tooMany(wait);

  let parsedBody: unknown;
  try {
    const text = await readBody(req);
    if (text === null) return errorResponse(413, -32000, "İstek çok büyük.");
    parsedBody = JSON.parse(text);
  } catch {
    return errorResponse(400, -32700, "Geçersiz istek.");
  }
  // Toplu istek güncel protokolde yok; tek istekte çok çağrı sınırı da delerdi.
  if (Array.isArray(parsedBody)) return errorResponse(400, -32600, "Toplu istek desteklenmiyor.");

  const server = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req, { parsedBody });
  } finally {
    await server.close();
  }
}
