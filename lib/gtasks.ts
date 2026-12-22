/* Google Tasks entegrasyonu.
   Pi'deki gogcli token'ından alınan refresh_token + OAuth client ile access token
   yenilenir ve Tasks API'ye doğrudan konuşulur. Kimlik bilgileri env'den gelir
   (repoda TUTULMAZ). tasks scope'u zaten bu token'da mevcut. */

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const REFRESH_TOKEN = process.env.GOOGLE_REFRESH_TOKEN || "";
const TASKLIST = process.env.GOOGLE_TASKLIST || "@default";

export function gtasksConfigured(): boolean {
  return !!(CLIENT_ID && CLIENT_SECRET && REFRESH_TOKEN);
}

const API = "https://tasks.googleapis.com/tasks/v1";
const TIMEOUT_MS = 15_000;
const MAX_PAGES = 20;

/** Google hatası: mesajda ve nesnede yalnız HTTP durum kodu bulunur (ağ hatasında o da yok). */
export class GoogleError extends Error {
  constructor(
    what: string,
    readonly status?: number
  ) {
    super(`${what} failed: ${status ?? "network"}`);
  }
}

/** Bütün Google istekleri buradan geçer: zaman aşımı var, asıl hata (URL, gövde) dışarı taşınmaz. */
async function request<T>(what: string, url: string, init: RequestInit): Promise<T> {
  let status: number | undefined;
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.ok) return (await res.json()) as T;
    status = res.status;
  } catch {
    // ağ, zaman aşımı ya da bozuk yanıt
  }
  throw new GoogleError(what, status);
}

let _token: { value: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  const now = Date.now();
  if (_token && _token.exp > now + 30_000) return _token.value;

  const body = new URLSearchParams({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    refresh_token: REFRESH_TOKEN,
    grant_type: "refresh_token",
  });
  const j = await request<{ access_token: string; expires_in: number }>(
    "token refresh",
    "https://oauth2.googleapis.com/token",
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body }
  );
  _token = { value: j.access_token, exp: now + j.expires_in * 1000 };
  return j.access_token;
}

/** Tasks API'ye yetkili istek; gövde verilirse JSON gönderilir. */
async function api<T>(what: string, path: string, method = "GET", body?: object): Promise<T> {
  const at = await accessToken();
  return request<T>(what, API + path, {
    method,
    headers: {
      Authorization: "Bearer " + at,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

const tasksPath = (list: string, taskId?: string) =>
  `/lists/${encodeURIComponent(list)}/tasks` + (taskId ? `/${encodeURIComponent(taskId)}` : "");

/** Google'ın döndürdüğü görev (yalnız kullanılan alanlar). */
export type RawTask = {
  id: string;
  title?: string;
  notes?: string;
  status?: string;
  due?: string;
  completed?: string;
  updated?: string;
  parent?: string;
  deleted?: boolean;
};

export type TaskList = { id: string; title?: string };

export type GTask = { id: string; title: string; notes?: string; due?: string }; // due: YYYY-MM-DD

export async function listOpenTasks(): Promise<GTask[]> {
  const j = await api<{ items?: RawTask[] }>(
    "tasks list",
    `${tasksPath(TASKLIST)}?showCompleted=false&maxResults=100`
  );
  return (j.items || [])
    .filter((t) => t.status !== "completed" && t.title && t.title.trim() !== "")
    .map((t) => {
      const notes = (t.notes || "").trim();
      const task: GTask = { id: t.id, title: t.title!.trim() };
      if (notes) task.notes = notes;
      if (t.due) task.due = t.due.slice(0, 10);
      return task;
    });
}

/** Sayfalı okuma; MAX_PAGES aşılırsa truncated:true. */
async function readPages<T>(what: string, path: string): Promise<{ items: T[]; truncated: boolean }> {
  const items: T[] = [];
  let token: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const j = await api<{ items?: T[]; nextPageToken?: string }>(
      what,
      path + (token ? `&pageToken=${encodeURIComponent(token)}` : "")
    );
    items.push(...(j.items || []));
    token = j.nextPageToken;
    if (!token) return { items, truncated: false };
  }
  return { items, truncated: true };
}

export function listTaskLists() {
  return readPages<TaskList>("tasklists list", "/users/@me/lists?maxResults=100");
}

/** Uygulamanın listesi; "@default" takma adını gerçek kimlik ve ada çevirir. */
export function getAppTaskList() {
  return api<TaskList>("tasklist get", `/users/@me/lists/${encodeURIComponent(TASKLIST)}`);
}

/** Bir listenin görevleri; silinenler hiç gelmez. */
export async function listTasks(list: string, showCompleted = true) {
  const r = await readPages<RawTask>(
    "tasks list",
    `${tasksPath(list)}?showCompleted=${showCompleted}&showHidden=true&showDeleted=false&maxResults=100`
  );
  return { ...r, items: r.items.filter((t) => !t.deleted) };
}

/** Tek görev; yoksa ya da silinmişse null. */
export async function getTask(list: string, taskId: string): Promise<RawTask | null> {
  try {
    const t = await api<RawTask>("task get", tasksPath(list, taskId));
    return t.deleted ? null : t;
  } catch (e) {
    // Google biçimi bozuk kimlikte 404 yerine 400 döner.
    if (e instanceof GoogleError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

/** Google son tarihi RFC 3339 ister ama yalnız günü saklar; saat API'den yazılamaz. */
const dueOf = (day?: string) => day && `${day}T00:00:00.000Z`;

// due: YYYY-MM-DD; verilmezse gövdeye hiç girmez.
export function createTask(
  title: string,
  notes?: string,
  list = TASKLIST,
  due?: string
): Promise<RawTask> {
  return api<RawTask>("task insert", tasksPath(list), "POST", {
    title,
    notes: notes || undefined,
    due: dueOf(due),
  });
}

// Verilmeyen alana dokunulmaz; notes "" verilirse açıklama silinir.
export function updateTask(
  taskId: string,
  title: string | undefined,
  notes?: string,
  list = TASKLIST,
  due?: string
): Promise<RawTask> {
  // JSON.stringify undefined alanları gövdeye koymaz.
  return api<RawTask>("task update", tasksPath(list, taskId), "PATCH", {
    title,
    notes,
    due: dueOf(due),
  });
}

export function completeTask(taskId: string, list = TASKLIST): Promise<RawTask> {
  return api<RawTask>("task patch", tasksPath(list, taskId), "PATCH", { status: "completed" });
}
