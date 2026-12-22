/* iPhone widget'ı için dar uç. Yetkisi bilerek üç işle sınırlı:
     GET  /api/widget/today      → bugün sırası olan alışkanlıklar
     POST /api/widget/done/<id>  → bugün yapıldı
     POST /api/widget/undo/<id>  → bugünkü yapıldı işaretini geri al
   Tarih, ad, not gibi hiçbir girdi alınmaz; istek gövdesi okunmaz. Anahtarı
   MCP'ninkinden ayrıdır (`widget-anahtar`), dosyası silinince yalnız bu uç kapanır. */
import { getState, markHabitDone, nowHM, toggleHabitOnDate } from "@/lib/logic";
import { RateLimiter } from "@/lib/rate-limit";
import { secretMatches } from "@/lib/secret-file";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };

// İki sayaç ayrıdır: başarısız denemeler doğru anahtarı hiçbir zaman kilitlemez.
const accepted = new RateLimiter(60, 1);
const rejected = new RateLimiter(20, 1000);

function reply(status: number, body: object, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

const tooMany = (wait: number) =>
  reply(429, { error: "Çok fazla istek." }, { "Retry-After": String(wait) });

/** İstek kabul edilmezse dönülecek yanıt; kabul edilirse null. */
function refuse(req: Request): Response | null {
  // isAuthed bilerek kullanılmaz: oradaki localhost kolaylığı burada açık kapı olur.
  const bearer = /^Bearer +(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!secretMatches("widget-anahtar", bearer)) {
    const wait = rejected.hit((req.headers.get("cf-connecting-ip") ?? "bilinmiyor").slice(0, 64));
    if (wait !== null) return tooMany(wait);
    return reply(401, { error: "Anahtar yok ya da yanlış." }, { "WWW-Authenticate": "Bearer" });
  }
  const wait = accepted.hit("anahtar");
  return wait === null ? null : tooMany(wait);
}

function today() {
  const state = getState();
  return {
    date: state.today,
    habits: state.habits
      .filter((h) => h.dueToday)
      .map((h) => ({
        id: h.id,
        name: h.name,
        // Etiket, "1 günde bir" ve 7 günü seçili haftalık planı da "her gün" sayar.
        every_day: h.scheduleLabel === "her gün",
        done: h.doneToday,
      })),
  };
}

const notFound = () => reply(404, { error: "Böyle bir adres yok." });

export async function GET(req: Request, { params }: Context) {
  const refused = refuse(req);
  if (refused) return refused;
  return (await params).path.join("/") === "today" ? reply(200, today()) : notFound();
}

export async function POST(req: Request, { params }: Context) {
  const refused = refuse(req);
  if (refused) return refused;
  const [, action, id] = /^(done|undo)\/([1-9]\d{0,8})$/.exec((await params).path.join("/")) ?? [];
  if (!action) return notFound();

  // Tarih buradan gelir; istemci başka gün seçemez. getState yalnız aktifleri verir.
  // Yalnız bugünün listesindeki alışkanlık işaretlenebilir. Geri almada bu aranmaz:
  // işareti kalkınca listeden çıkan alışkanlıkta tekrarlanan istek de 200 alsın.
  const state = getState();
  const habit = state.habits.find((h) => h.id === Number(id) && (h.dueToday || action === "undo"));
  if (!habit) return reply(404, { error: "Alışkanlık bugünün listesinde yok." });

  // Zaten istenen durumdaysa hiçbir şey yazılmaz (ilk işaretin saati de korunur).
  let changed = false;
  if (action === "done") {
    changed = markHabitDone(habit.id, state.today, nowHM());
  } else if (habit.doneToday) {
    toggleHabitOnDate(habit.id, state.today, false);
    changed = true;
  }
  return reply(200, { changed, ...today() });
}
