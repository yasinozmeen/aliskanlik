import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "aliskanlik.db");

let _db: Database.Database | null = null;

export function db(): Database.Database {
  if (_db) return _db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  _db = new Database(DB_PATH);
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  migrate(_db);
  return _db;
}

function migrate(d: Database.Database) {
  d.exec(`
    -- Alışkanlıklar: kullanıcının takip ettiği listeler (Sheets 'Ayarlar' karşılığı)
    CREATE TABLE IF NOT EXISTS habits (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      active     INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Kayıtlar: bir alışkanlığın hangi gün, günün hangi saatinde yapıldığı.
    -- Gün başına en fazla bir kayıt (Sheets matrisindeki tek hücre karşılığı).
    -- time = "HH:MM" (yapılma saati); saat dağılımı istatistiği bundan hesaplanır.
    CREATE TABLE IF NOT EXISTS logs (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      habit_id INTEGER NOT NULL,
      date     TEXT NOT NULL,            -- YYYY-MM-DD
      time     TEXT NOT NULL,            -- HH:MM
      UNIQUE (habit_id, date),
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_logs_habit_date ON logs (habit_id, date);
    CREATE INDEX IF NOT EXISTS idx_logs_date ON logs (date);

    -- Günün ek bilgisi: atlandı işareti, süre ve not. Yapılma kaydı logs'ta kalır;
    -- atlanan gün yapılmış sayılmaz, seri için sıradan boş gündür.
    CREATE TABLE IF NOT EXISTS day_details (
      habit_id   INTEGER NOT NULL,
      date       TEXT NOT NULL,          -- YYYY-MM-DD
      skipped    INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1)),
      minutes    INTEGER,
      note       TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (habit_id, date),
      FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
    );

    -- Genel görev sayacı (Sheets 'Gorevler' karşılığı): dashboard'dan kapatılan
    -- Google Tasks görevlerinin günlük adedi. Seri hesabı bundan.
    CREATE TABLE IF NOT EXISTS task_counts (
      date  TEXT PRIMARY KEY,           -- YYYY-MM-DD
      count INTEGER NOT NULL DEFAULT 0
    );

    -- Anahtar/değer durum (esnek genişleme için)
    CREATE TABLE IF NOT EXISTS state (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

  `);

  const habitColumns = d.pragma("table_info(habits)") as { name: string }[];
  const hasColumn = (name: string) => habitColumns.some((column) => column.name === name);

  // Periyodik plan: alışkanlık her gün değil, N günde bir ya da haftanın belirli
  // günlerinde sırası gelebilir. Mevcut kayıtlar varsayılan olarak 'daily' kalır.
  //   schedule_kind : 'daily' | 'interval' | 'weekly'
  //   interval_days : 'interval' için kaç günde bir
  //   anchor_mode   : 'last'  = son yapılıştan itibaren say (kaçırınca sıra kayar)
  //                   'fixed' = anchor_date'ten itibaren sabit takvim
  //   anchor_date   : 'fixed' modun başlangıç günü (YYYY-MM-DD)
  //   weekdays      : 'weekly' için "1,4" (1=Pazartesi … 7=Pazar)
  if (!hasColumn("schedule_kind")) {
    d.exec("ALTER TABLE habits ADD COLUMN schedule_kind TEXT NOT NULL DEFAULT 'daily'");
  }
  if (!hasColumn("interval_days")) {
    d.exec("ALTER TABLE habits ADD COLUMN interval_days INTEGER NOT NULL DEFAULT 1");
  }
  if (!hasColumn("anchor_mode")) {
    d.exec("ALTER TABLE habits ADD COLUMN anchor_mode TEXT NOT NULL DEFAULT 'last'");
  }
  if (!hasColumn("anchor_date")) {
    d.exec("ALTER TABLE habits ADD COLUMN anchor_date TEXT");
  }
  if (!hasColumn("weekdays")) {
    d.exec("ALTER TABLE habits ADD COLUMN weekdays TEXT NOT NULL DEFAULT ''");
  }

  // Bildirim Ayarları
  if (!hasColumn("notify_mode")) {
    d.exec("ALTER TABLE habits ADD COLUMN notify_mode TEXT NOT NULL DEFAULT 'standard'");
  }
  if (!hasColumn("notify_time")) {
    d.exec("ALTER TABLE habits ADD COLUMN notify_time TEXT");
  }
  if (!hasColumn("notify_interval")) {
    d.exec("ALTER TABLE habits ADD COLUMN notify_interval INTEGER");
  }
  if (!hasColumn("last_notified_at")) {
    d.exec("ALTER TABLE habits ADD COLUMN last_notified_at TEXT");
  }

  const c = (d.prepare("SELECT COUNT(*) AS c FROM habits").get() as { c: number }).c;
  if (c === 0) seed(d);
}

function seed(d: Database.Database) {
  // Sheets'te 2026-06-28 itibarıyla aktif olan 4 alışkanlık.
  const defaults = ["Kitap", "Chart İzleme", "Tellkin-Dua", "Kalori takibi"];
  const ins = d.prepare(
    "INSERT INTO habits (name, active, sort_order) VALUES (?, 1, ?)"
  );
  const tx = d.transaction(() => {
    defaults.forEach((name, i) => ins.run(name, i));
  });
  tx();
}
