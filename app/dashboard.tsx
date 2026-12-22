"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import type { AppState, HabitState, HeatCell } from "@/lib/logic";
import { DUA_TEXT, isTelkinDua } from "@/lib/dua";

type GTask = { id: string; title: string; notes?: string; due?: string };

/* ————————————————————————— Yardımcılar ————————————————————————— */

function fmtDate(iso: string) {
  const d = new Date(iso + "T12:00:00");
  return {
    gun: d.toLocaleDateString("tr-TR", { weekday: "long" }),
    tarih: d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }),
  };
}

/** "17 Ağu" · yarın/öbür gün ise gün adı yerine yakınlık yazar. */
function fmtNextDue(iso: string, today: string) {
  const diff = Math.round(
    (new Date(iso + "T12:00:00").getTime() - new Date(today + "T12:00:00").getTime()) / 86400000
  );
  if (diff === 1) return "yarın";
  if (diff === 2) return "öbür gün";
  return new Date(iso + "T12:00:00").toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
  });
}

type TaskTitlePart =
  | { type: "text"; value: string }
  | { type: "link"; url: string; number: number };

function splitTaskTitle(title: string): TaskTitlePart[] {
  const parts: TaskTitlePart[] = [];
  let cursor = 0;
  let linkNumber = 0;

  for (const match of title.matchAll(/(?:https?|codex):\/\/[^\s]+/gi)) {
    const start = match.index ?? 0;
    const rawUrl = match[0];
    const url = rawUrl.replace(/[)\]},.;!]+$/g, "");
    const trailing = rawUrl.slice(url.length);

    if (start > cursor) parts.push({ type: "text", value: title.slice(cursor, start) });
    if (url) {
      linkNumber += 1;
      parts.push({ type: "link", url, number: linkNumber });
    }
    if (trailing) parts.push({ type: "text", value: trailing });
    cursor = start + rawUrl.length;
  }

  if (cursor < title.length) parts.push({ type: "text", value: title.slice(cursor) });
  return parts.length ? parts : [{ type: "text", value: title }];
}

// Rozet metni: tek satırlık notta "not", uzun notta satır sayısı da görünür.
function noteBadge(notes: string): string {
  const lines = notes.split("\n").filter((l) => l.trim() !== "").length;
  return lines > 1 ? `not · ${lines} satır` : "not";
}

function TaskTitle({
  title,
  className = "font-body text-[0.9rem] leading-snug break-words",
}: {
  title: string;
  className?: string;
}) {
  return (
    <span className={className}>
      {splitTaskTitle(title).map((part, index) =>
        part.type === "link" ? (
          <a
            key={`link-${index}`}
            href={part.url}
            target="_blank"
            rel="noopener noreferrer"
            title={part.url}
            aria-label={`Bağlantı ${part.number}: ${part.url}`}
            className="relative mx-0.5 inline-flex items-center gap-1 px-1 align-baseline font-mono text-[0.68rem] font-bold uppercase text-[var(--color-ink)] underline decoration-[3px] decoration-[var(--color-pop)] underline-offset-[3px] after:absolute after:-inset-x-1 after:-inset-y-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-pop-deep)]"
          >
            link {part.number}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.25"
              strokeLinecap="square"
              strokeLinejoin="miter"
              className="h-3.5 w-3.5"
            >
              <path d="M14 5h5v5" />
              <path d="m10 14 9-9" />
              <path d="M19 14v5H5V5h5" />
            </svg>
          </a>
        ) : (
          <span key={`text-${index}`} className="whitespace-pre-wrap">
            {part.value}
          </span>
        )
      )}
    </span>
  );
}

/* ————————————————————————— Alışkanlık kartı ————————————————————————— */

function HabitCard({
  habit,
  index,
  busy,
  today,
  onToggle,
}: {
  habit: HabitState;
  index: number;
  busy: boolean;
  today: string;
  onToggle: (on: boolean) => void;
}) {
  const done = habit.doneToday;
  const periodic = habit.scheduleLabel !== "her gün";
  return (
    <button
      onClick={() => !busy && onToggle(!done)}
      className={`press brut text-left p-3.5 flex flex-col min-h-[9.5rem] ${
        done ? "bg-[var(--color-green)] text-[var(--color-cream)]" : "bg-[var(--color-cream)]"
      } ${busy ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between">
        <span
          className={`label text-[0.65rem] ${done ? "text-[var(--color-cream)]/70" : "text-[var(--color-muted)]"}`}
        >
          {String(index + 1).padStart(2, "0")}
        </span>
        <span
          className={`w-6 h-6 border-2 flex items-center justify-center text-sm font-black ${
            done
              ? "border-[var(--color-cream)] bg-[var(--color-cream)] text-[var(--color-green)]"
              : "border-[var(--color-ink)] bg-transparent"
          }`}
        >
          {done ? "✓" : ""}
        </span>
      </div>

      <h3 className="font-display font-black uppercase leading-[0.95] text-[1.05rem] mt-1 break-words">
        {habit.name}
      </h3>

      {periodic && (
        <span
          className={`label mt-1.5 inline-block self-start px-1.5 py-0.5 text-[0.5rem] leading-tight ${
            done
              ? "bg-[var(--color-cream)]/20 text-[var(--color-cream)]"
              : "bg-[var(--color-pop-pale)] text-[var(--color-pop-deep)]"
          }`}
        >
          {habit.scheduleLabel}
        </span>
      )}

      <div className="mt-auto pt-2">
        <div className="flex items-end gap-1.5">
          <span
            className={`font-mono font-bold leading-none text-[2.4rem] flood ${
              done ? "" : habit.streak > 0 ? "text-[var(--color-pop)]" : "text-[var(--color-ink)]"
            }`}
            key={habit.streak}
          >
            {habit.streak}
          </span>
          <span
            className={`label text-[0.6rem] pb-1.5 leading-[1.1] ${
              done ? "text-[var(--color-cream)]/80" : "text-[var(--color-muted)]"
            }`}
          >
            {periodic ? "kez" : "gün"}
            <br />
            üst üste
          </span>
        </div>
        <div
          className={`label text-[0.62rem] mt-1.5 ${
            done ? "text-[var(--color-cream)]/80" : "text-[var(--color-muted)]"
          }`}
        >
          RKR {habit.record} · AY %{habit.monthPct}
          {done && habit.doneTime ? ` · ${habit.doneTime}` : ""}
        </div>
        {periodic && done && habit.nextDue && (
          <div
            className={`label text-[0.58rem] mt-1 ${
              done ? "text-[var(--color-cream)]" : "text-[var(--color-pop-deep)]"
            }`}
          >
            sıradaki {fmtNextDue(habit.nextDue, today)}
          </div>
        )}
      </div>
    </button>
  );
}

/* ————————————————————————— İstatistik çubukları ————————————————————————— */

function MonthBars({ habits }: { habits: HabitState[] }) {
  return (
    <div className="flex flex-col gap-2.5">
      {habits.map((h) => (
        <div key={h.id} className="flex items-center gap-2.5">
          <span className="label text-[0.62rem] w-[5.5rem] shrink-0 truncate">{h.name}</span>
          <div className="flex-1 h-4 border-2 border-[var(--color-ink)] bg-[var(--color-cream-2)] relative">
            <div
              className="h-full bg-[var(--color-pop)]"
              style={{ width: `${Math.min(100, h.monthPct)}%` }}
            />
          </div>
          <span className="label text-[0.62rem] w-9 text-right shrink-0">%{h.monthPct}</span>
        </div>
      ))}
    </div>
  );
}

const SEG = [
  { key: "sabah", color: "var(--color-pop)" },
  { key: "ogle", color: "var(--color-blue)" },
  { key: "aksam", color: "var(--color-ink)" },
  { key: "gece", color: "#9CA3AF" },
] as const;

function TimeBars({ habits }: { habits: HabitState[] }) {
  return (
    <div className="flex flex-col gap-2.5">
      {habits.map((h) => {
        const total = SEG.reduce((s, seg) => s + h.timeDist[seg.key], 0);
        return (
          <div key={h.id} className="flex items-center gap-2.5">
            <span className="label text-[0.62rem] w-[5.5rem] shrink-0 truncate">{h.name}</span>
            <div className="flex-1 h-4 border-2 border-[var(--color-ink)] bg-[var(--color-cream-2)] flex overflow-hidden">
              {total === 0 ? (
                <span className="label text-[0.55rem] text-[var(--color-muted)] pl-1.5 self-center">
                  —
                </span>
              ) : (
                SEG.map((seg) => {
                  const v = h.timeDist[seg.key];
                  if (v === 0) return null;
                  return (
                    <div
                      key={seg.key}
                      style={{ width: `${(v / total) * 100}%`, background: seg.color }}
                    />
                  );
                })
              )}
            </div>
          </div>
        );
      })}
      <div className="label text-[0.58rem] text-[var(--color-muted)] flex flex-wrap gap-x-3 gap-y-1 mt-0.5">
        <span>
          <span style={{ color: "var(--color-pop)" }}>■</span> sabah
        </span>
        <span>
          <span style={{ color: "var(--color-blue)" }}>■</span> öğle
        </span>
        <span>
          <span style={{ color: "var(--color-ink)" }}>■</span> akşam
        </span>
        <span>
          <span style={{ color: "#9CA3AF" }}>■</span> gece
        </span>
      </div>
    </div>
  );
}

/* ————————————————————————— Isı haritası ————————————————————————— */

const AYK = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

function weekday(iso: string) {
  return (new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7; // Pzt=0
}
function monthOf(iso: string) {
  return Number(iso.split("-")[1]) - 1;
}

function HeatMap({ cells, total }: { cells: HeatCell[]; total: number }) {
  // Haftalara (sütun) böl — her sütun Pzt→Paz
  const weeks: (HeatCell | null)[][] = [];
  let col: (HeatCell | null)[] = new Array(7).fill(null);
  for (const c of cells) {
    const wd = weekday(c.date);
    if (wd === 0 && col.some((x) => x !== null)) {
      weeks.push(col);
      col = new Array(7).fill(null);
    }
    col[wd] = c;
  }
  if (col.some((x) => x !== null)) weeks.push(col);
  // En yeni hafta EN SOLDA olsun (kullanıcı isteği): kronolojiyi ters çevir
  const weeksRev = [...weeks].reverse();

  function color(count: number) {
    if (count <= 0) return "var(--color-line)";
    if (count >= total) return "var(--color-pop-deep)";
    const r = count / Math.max(1, total);
    if (r >= 0.66) return "var(--color-pop)";
    if (r >= 0.33) return "var(--color-pop-soft)";
    return "var(--color-pop-pale)";
  }

  // Ay etiketleri: bir sütunun ayı solundakinden (daha yeni) farklıysa yaz
  const monthLabels = weeksRev.map((w) => {
    const first = w.find((x) => x !== null);
    return first ? monthOf(first.date) : -1;
  });

  const GAP = 2;
  const LABW = 22;
  const days = ["Pzt", "", "Çar", "", "Cum", "", ""];

  // Sabit genişlik, kaydırma yok: sütunlar flex-1 ile alanı doldurur, kareler aspect-square
  return (
    <div>
      {/* Ay etiketleri */}
      <div className="flex mb-1" style={{ gap: GAP }}>
        <div style={{ width: LABW }} className="shrink-0" />
        {weeksRev.map((_, i) => {
          const m = monthLabels[i];
          const show = m >= 0 && m !== monthLabels[i - 1];
          return (
            <div
              key={i}
              className="flex-1 label text-[0.5rem] text-[var(--color-muted)] whitespace-nowrap"
            >
              {show ? AYK[m] : ""}
            </div>
          );
        })}
      </div>

      <div className="flex items-stretch" style={{ gap: GAP }}>
        {/* Gün etiketleri */}
        <div className="flex flex-col shrink-0" style={{ width: LABW, gap: GAP }}>
          {days.map((g, i) => (
            <div
              key={i}
              className="flex-1 label text-[0.5rem] text-[var(--color-muted)] flex items-center justify-end"
            >
              {g}
            </div>
          ))}
        </div>

        {/* Sütunlar (en yeni solda) */}
        {weeksRev.map((w, i) => (
          <div key={i} className="flex-1 flex flex-col" style={{ gap: GAP }}>
            {w.map((cell, j) => (
              <div
                key={j}
                className="aspect-square"
                title={cell ? `${cell.date}: ${cell.count}` : ""}
                style={{
                  background: cell ? color(cell.count) : "transparent",
                  border: cell ? "1px solid rgba(10,10,10,0.12)" : "none",
                }}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Legend */}
      <div
        className="label text-[0.55rem] text-[var(--color-muted)] flex items-center gap-1.5 mt-2"
        style={{ marginLeft: LABW }}
      >
        az
        {["var(--color-pop-pale)", "var(--color-pop-soft)", "var(--color-pop)", "var(--color-pop-deep)"].map(
          (c, i) => (
            <span key={i} style={{ width: 11, height: 11, background: c, display: "inline-block" }} />
          )
        )}
        çok
      </div>
    </div>
  );
}

/* ————————————————————————— Bölüm başlığı ————————————————————————— */

function Band({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="band text-[0.72rem] font-bold px-3 py-2 mb-3 flex items-center">
      <span className="flex-1">{children}</span>
      {action}
    </div>
  );
}


/** Görevin son tarihi: "bugün" · "yarın" · "17 Ağu" (başka yılsa yılıyla). */
function fmtDue(iso: string, today: string) {
  if (iso === today) return "bugün";
  if (iso.slice(0, 4) === today.slice(0, 4)) return fmtNextDue(iso, today);
  const near = fmtNextDue(iso, today);
  return /^\d/.test(near) ? `${near} ${iso.slice(0, 4)}` : near;
}

/** Klavyeyle yazarken yıl yarım kalabilir ("0026-05-10"); öyle bir tarih gönderilmez. */
const dueReady = (due: string) => due === "" || /^20\d\d-/.test(due);

/**
 * Son tarih düğmesi: görünen kısım bizim, üstündeki saydam alan cihazın kendi takvimini açar.
 * Alan boşaltılırsa (takvimdeki "Sil") onChange("") gelir; ne yapılacağına çağıran karar verir.
 */
function DuePicker({
  value,
  today,
  empty,
  disabled,
  onChange,
  className,
}: {
  value: string;
  today: string;
  empty: string;
  disabled: boolean;
  onChange: (due: string) => void;
  className: string;
}) {
  return (
    <span
      className={`press label relative inline-flex items-center border-2 border-[var(--color-ink)] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-pop)] has-[:disabled]:opacity-40 ${
        value ? "bg-[var(--color-pop-pale)]" : "bg-[var(--color-cream)]"
      } ${className}`}
    >
      <span key={value} aria-hidden="true" className="dim-in whitespace-nowrap">
        {value ? fmtDue(value, today) : empty}
      </span>
      <input
        type="date"
        min="2000-01-01"
        max="2099-12-31"
        value={value}
        disabled={disabled}
        aria-label="Son tarih"
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          // Telefonda dokunmak takvimi zaten açar; masaüstünde yalnız simgesi açardı.
          if (!window.matchMedia("(pointer: fine)").matches) return;
          try {
            e.currentTarget.showPicker();
          } catch {
            // Tarayıcı desteklemiyorsa alan klavyeyle doldurulabilir.
          }
        }}
        className="absolute inset-0 h-full w-full min-w-0 cursor-pointer appearance-none text-base opacity-0"
      />
    </span>
  );
}

/* ————————————————————————— Ana bileşen ————————————————————————— */

export default function Dashboard({ initial }: { initial: AppState }) {
  const [state, setState] = useState<AppState>(initial);
  const [tasks, setTasks] = useState<GTask[]>([]);
  const [tasksConfigured, setTasksConfigured] = useState(true);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [habitBusy, setHabitBusy] = useState<number | null>(null);
  const [taskBusy, setTaskBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);
  const [newDue, setNewDue] = useState("");
  const [editNotes, setEditNotes] = useState("");
  // Düzenleme açıldığında görülen açıklama. Kaydederken açıklama yalnız bundan farklıysa
  // gönderilir: tarayıcı önbelleğinden gelen eski (notsuz) kayıtla Google'daki notu silmeyelim.
  const [editNotesOrig, setEditNotesOrig] = useState("");
  const [editDue, setEditDue] = useState("");
  const [editDueOrig, setEditDueOrig] = useState("");
  const noteTimer = useRef<number | null>(null);
  const noteOpener = useRef<HTMLElement | null>(null);
  // Açıklama sayfası: hangi görevin notu açık + kapanış animasyonu sürüyor mu
  const [noteTaskId, setNoteTaskId] = useState<string | null>(null);
  const [noteClosing, setNoteClosing] = useState(false);
  const [duaOpen, setDuaOpen] = useState(false);

  const loadTasks = useCallback(async () => {
    let hasCache = false;
    try {
      const cached = localStorage.getItem("tasksCache");
      if (cached) {
        const parsed = JSON.parse(cached);
        setTasks(parsed.tasks);
        setState((s) => ({ ...s, tasks: parsed.stats }));
        hasCache = true;
      }
    } catch (e) {
      // Ignore cache parse error
    }
    
    if (hasCache) {
      setTasksLoading(false);
    }

    try {
      const r = await fetch("/api/tasks");
      if (!r.ok) return;
      const j = await r.json();
      setTasks(j.tasks || []);
      setTasksConfigured(j.configured);
      setState((s) => ({ ...s, tasks: j.stats }));
    } finally {
      setTasksLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    if (!tasksLoading) {
      localStorage.setItem("tasksCache", JSON.stringify({ tasks, stats: state.tasks }));
    }
  }, [tasks, state.tasks, tasksLoading]);

  async function toggleHabit(habitId: number, on: boolean) {
    const habit = state.habits.find((item) => item.id === habitId);


    setHabitBusy(habitId);
    try {
      const r = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "toggle", payload: { habitId, on } }),
      });
      const j = await r.json();
      if (j.ok) {
        setState(j.state);
        if (on && habit && isTelkinDua(habit.name)) setDuaOpen(true);
      }
    } finally {
      setHabitBusy(null);
    }
  }


  async function completeTask(taskId: string) {
    setTaskBusy(taskId);
    try {
      const r = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId }),
      });
      const j = await r.json();
      if (j.ok) {
        setTasks(j.tasks || []);
        setState((s) => ({ ...s, tasks: j.stats }));
      }
    } finally {
      setTaskBusy(null);
    }
  }

  async function addTask() {
    const title = newTitle.trim();
    if (!title || addBusy || !dueReady(newDue)) return;
    setAddBusy(true);
    try {
      const r = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, notes: newNotes, due: newDue || undefined }),
      });
      const j = await r.json();
      if (j.ok) {
        setTasks(j.tasks || []);
        resetAddForm();
        setAdding(false);
      }
    } finally {
      setAddBusy(false);
    }
  }

  function resetAddForm() {
    setNewTitle("");
    setNewNotes("");
    setNewDue("");
    setNotesOpen(false);
  }

  function startEditingTask(task: GTask) {
    setAdding(false);
    resetAddForm();
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditNotes(task.notes || "");
    setEditNotesOrig(task.notes || "");
    setEditDue(task.due || "");
    setEditDueOrig(task.due || "");
    setEditError("");
  }

  function cancelEditingTask() {
    setEditingTaskId(null);
    setEditTitle("");
    setEditNotes("");
    setEditError("");
  }

  function openNote(taskId: string, opener?: HTMLElement) {
    // Kapanmakta olan sayfanın zamanlayıcısı yeni açılanı kapatmasın.
    if (noteTimer.current !== null) window.clearTimeout(noteTimer.current);
    noteTimer.current = null;
    noteOpener.current = opener || null;
    setNoteClosing(false);
    setNoteTaskId(taskId);
  }

  // Kapanış animasyonu bitince sayfayı kaldır (süre globals.css'teki .sheet-out ile aynı),
  // odağı sayfayı açan rozete geri ver.
  const closeNote = useCallback(() => {
    setNoteClosing(true);
    if (noteTimer.current !== null) window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => {
      noteTimer.current = null;
      setNoteTaskId(null);
      setNoteClosing(false);
      noteOpener.current?.focus({ preventScroll: true });
      noteOpener.current = null;
    }, 200);
  }, []);

  // Sayfa gerçekten ekrandaysa true. Görev listeden düşerse (başka yerden kapatıldı) ya da
  // notu silinirse false olur; kaydırma kilidi buna bağlı olduğu için takılı kalmaz.
  const noteTask = noteTaskId ? tasks.find((t) => t.id === noteTaskId) : undefined;
  const noteShown = !!noteTask?.notes;

  // Açıklama sayfası açıkken: Esc kapatır, arkadaki sayfa kaymaz.
  useEffect(() => {
    if (!noteShown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeNote();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [noteShown, closeNote]);

  async function saveTask(taskId: string) {
    const title = editTitle.trim();
    if (!title || editBusy || !dueReady(editDue)) return;
    setEditBusy(true);
    setEditError("");
    try {
      const r = await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId,
          title,
          notes: editNotes.trim() === editNotesOrig.trim() ? undefined : editNotes,
          due: editDue === editDueOrig ? undefined : editDue,
        }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) {
        setEditError("Görev güncellenemedi. Tekrar dene.");
        return;
      }
      setTasks(j.tasks || []);
      setEditingTaskId(null);
      setEditTitle("");
      setEditNotes("");
    } catch {
      setEditError("Bağlantı kurulamadı. Değişiklik kaydedilmedi.");
    } finally {
      setEditBusy(false);
    }
  }

  const { gun, tarih } = fmtDate(state.today);
  const dueHabits = state.habits.filter((h) => h.dueToday);
  const upcomingHabits = state.habits.filter((h) => !h.dueToday);

  return (
    <main className="min-h-[100dvh] px-4 py-6 max-w-lg mx-auto pb-16 md:max-w-[72rem] md:grid md:grid-cols-[1fr_360px] lg:grid-cols-[1fr_420px] md:gap-x-8 md:items-start">

      {duaOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/55 px-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dua-baslik"
          aria-describedby="dua-metin"
        >
          <div className="brut drop w-full max-w-sm bg-[var(--color-cream)] p-4">
            <p className="label text-[0.62rem] text-[var(--color-pop-deep)]">telkin-dua tamam</p>
            <h2 id="dua-baslik" className="font-display font-black uppercase text-[1.65rem] leading-none mt-1">
              Bir dua daha
            </h2>
            <p id="dua-metin" className="font-body font-medium text-[1.02rem] leading-relaxed mt-4">
              {DUA_TEXT}
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setDuaOpen(false)}
              className="press brut-sm mt-5 w-full bg-[var(--color-pop)] px-4 py-3 font-display font-black uppercase text-sm"
            >
              Amin
            </button>
          </div>
        </div>
      )}

      {noteTask && noteTask.notes && (
        <div
          className={`fixed inset-0 z-50 flex items-end justify-center bg-[var(--color-ink)]/55 ${
            noteClosing ? "dim-out" : "dim-in"
          }`}
          onClick={closeNote}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="not-baslik"
            onClick={(e) => e.stopPropagation()}
            className={`flex max-h-[86dvh] w-full max-w-xl flex-col border-x-[3px] border-t-[3px] border-[var(--color-ink)] bg-[var(--color-cream)] ${
              noteClosing ? "sheet-out" : "sheet-in"
            }`}
          >
            <div className="flex items-center justify-between gap-3 border-b-[3px] border-[var(--color-ink)] bg-[var(--color-pop)] px-3 py-2.5">
              <h2
                id="not-baslik"
                className="min-w-0 break-words font-display text-[1.15rem] font-black uppercase leading-tight"
              >
                {noteTask.title}
              </h2>
              <button
                type="button"
                autoFocus
                onClick={closeNote}
                aria-label="Açıklamayı kapat"
                className="press grid h-11 w-11 shrink-0 place-items-center border-2 border-[var(--color-ink)] bg-[var(--color-cream)] font-display text-xl font-black leading-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ink)]"
              >
                ×
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
              <TaskTitle
                title={noteTask.notes}
                className="block font-body text-[0.95rem] leading-relaxed break-words"
              />
            </div>
            <div className="grid grid-cols-2 border-t-2 border-[var(--color-ink)] pb-[env(safe-area-inset-bottom)]">
              <button
                type="button"
                onClick={() => {
                  setNoteTaskId(null);
                  startEditingTask(noteTask);
                }}
                disabled={taskBusy !== null || editBusy}
                className="label min-h-12 px-3 text-[0.66rem] font-bold active:bg-[var(--color-cream-2)] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[var(--color-pop)]"
              >
                düzenle
              </button>
              <button
                type="button"
                onClick={() => {
                  setNoteTaskId(null);
                  completeTask(noteTask.id);
                }}
                disabled={taskBusy !== null || editBusy}
                className="label min-h-12 border-l-2 border-[var(--color-ink)] bg-[var(--color-green)] px-3 text-[0.66rem] font-bold text-[var(--color-cream)] active:bg-[var(--color-green-deep)] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[var(--color-ink)]"
              >
                tamamla ✓
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ————— MASTHEAD ————— */}
      <header className="rise flex items-start justify-between mb-6 md:col-span-full md:mb-8">
        <div className="min-w-0">
          <h1 className="font-display font-black uppercase leading-[0.85] text-[clamp(2rem,10.5vw,3.2rem)] tracking-tight">
            Alışkanlık
          </h1>
          <span className="inline-block mt-1 px-2.5 py-0.5 font-display font-black text-xl bg-[var(--color-pop)] text-[var(--color-cream)]">
            TAKİBİ
          </span>
          <p className="label text-[0.62rem] text-[var(--color-muted)] mt-2">
            {gun} // {tarih}
          </p>
        </div>
        <div className="brut-sm bg-[var(--color-ink)] text-[var(--color-cream)] px-3 py-2 text-center shrink-0">
          <div className="font-mono font-bold text-2xl leading-none">
            {state.score.done}
            <span className="text-[var(--color-pop)]">/</span>
            {state.score.total}
          </div>
          <div className="label text-[0.5rem] text-[var(--color-cream)]/60 mt-1">bugün</div>
        </div>
      </header>

      <div className="flex flex-col">
        {/* ————— BUGÜN (SOL SÜTUN) ————— */}
        <section className="rise mb-8" style={{ animationDelay: "60ms" }}>
        <Band>bugün ▸ tıkla ve işaretle</Band>
        {dueHabits.length === 0 ? (
          <p className="brut-sm bg-[var(--color-cream)] px-3 py-3 label text-[0.68rem]">
            bugün planlı alışkanlık yok ✓
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {dueHabits.map((h, i) => (
              <HabitCard
                key={h.id}
                habit={h}
                index={i}
                today={state.today}
                busy={habitBusy === h.id}
                onToggle={(on) => toggleHabit(h.id, on)}
              />
            ))}
          </div>
        )}

        {upcomingHabits.length > 0 && (
          <div className="mt-4">
            <p className="label text-[0.58rem] text-[var(--color-muted)] mb-2">
              sırası gelmedi ▸ erken yapacaksan tıkla
            </p>
            <div className="flex flex-col gap-1.5">
              {upcomingHabits.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => toggleHabit(h.id, true)}
                  disabled={habitBusy === h.id}
                  aria-label={`${h.name} — ${h.scheduleLabel}, sıradaki ${
                    h.nextDue ? fmtNextDue(h.nextDue, state.today) : "bilinmiyor"
                  }. Erken işaretlemek için dokun.`}
                  className="press flex min-h-11 items-center gap-2.5 border-2 border-dashed border-[var(--color-line)] bg-transparent px-3 py-2 text-left transition-colors hover:bg-[var(--color-cream)] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-pop-deep)]"
                >
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 border-2 border-dashed border-[var(--color-muted)]"
                  />
                  {/* Ad her zaman öncelikli: plan etiketi de kırpılabilir, böylece
                      uzun etiket adı sıfıra indiremiyor. */}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-display font-bold uppercase text-[0.85rem]">
                      {h.name}
                    </span>
                    <span className="label truncate text-[0.55rem] text-[var(--color-muted)]">
                      {h.scheduleLabel}
                    </span>
                  </span>
                  <span className="label shrink-0 text-[0.6rem] font-bold text-[var(--color-pop-deep)]">
                    {h.nextDue ? fmtNextDue(h.nextDue, state.today) : "—"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        </section>
      </div>

      <div className="flex flex-col">
        {/* ————— GENEL GÖREVLER (SAĞ SÜTUN) ————— */}
      <section className="rise mb-8" style={{ animationDelay: "120ms" }}>
        <Band
          action={
            tasksConfigured ? (
              <button
                type="button"
                aria-label={adding ? "Görev eklemeyi kapat" : "Yeni görev ekle"}
                aria-expanded={adding}
                onClick={() => {
                  cancelEditingTask();
                  setAdding((v) => !v);
                }}
                className="press -my-2 -mr-3 w-11 h-11 grid place-items-center border-l-2 border-[var(--color-cream)]/30 text-[var(--color-pop)] font-display font-black text-2xl leading-none focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[var(--color-pop)]"
              >
                <span className={`transition-transform duration-200 ${adding ? "rotate-45" : ""}`}>
                  +
                </span>
              </button>
            ) : null
          }
        >
          google tasks
        </Band>

        {adding && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addTask();
            }}
            className="drop brut-sm bg-[var(--color-cream)] px-3 py-2.5 mb-3 flex flex-col"
          >
            <textarea
              autoFocus
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  addTask();
                } else if (e.key === "Escape") {
                  resetAddForm();
                  setAdding(false);
                }
              }}
              disabled={addBusy}
              placeholder="görev yaz, enter'a bas…"
              aria-label="Görev başlığı"
              rows={1}
              className="w-full min-w-0 bg-transparent outline-none font-body text-[0.9rem] placeholder:text-[var(--color-muted)] resize-none overflow-hidden pt-1"
            />
            <div className={`fold ${notesOpen ? "fold-open" : ""}`}>
              <div>
                <textarea
                  id="new-task-notes"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      addTask();
                    } else if (e.key === "Escape") {
                      resetAddForm();
                      setAdding(false);
                    }
                  }}
                  disabled={addBusy}
                  tabIndex={notesOpen ? 0 : -1}
                  aria-hidden={!notesOpen}
                  aria-label="Görev açıklaması"
                  maxLength={8192}
                  placeholder="açıklama (isteğe bağlı)…"
                  rows={3}
                  className="mt-2 block w-full border-2 border-[var(--color-ink)] bg-[var(--color-cream-2)] px-2.5 py-2 font-body text-[0.9rem] placeholder:text-[var(--color-muted)] resize-none outline-none focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[var(--color-pop)]"
                />
              </div>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                aria-expanded={notesOpen}
                aria-controls="new-task-notes"
                onClick={() => {
                  const next = !notesOpen;
                  setNotesOpen(next);
                  if (next) {
                    document.getElementById("new-task-notes")?.focus({ preventScroll: true });
                  } else {
                    setNewNotes("");
                  }
                }}
                disabled={addBusy}
                className={`press label text-[0.6rem] border-2 border-[var(--color-ink)] px-2.5 py-1.5 transition-colors disabled:opacity-40 ${
                  notesOpen ? "bg-[var(--color-pop-pale)]" : "bg-[var(--color-cream)]"
                }`}
              >
                {notesOpen ? "− açıklama" : "+ açıklama"}
              </button>
              <DuePicker
                value={newDue}
                today={state.today}
                empty="+ tarih"
                disabled={addBusy}
                onChange={setNewDue}
                className="px-2.5 py-1.5 text-[0.6rem]"
              />
              {newDue && (
                <button
                  type="button"
                  onClick={() => setNewDue("")}
                  disabled={addBusy}
                  aria-label="Tarihten vazgeç"
                  className="dim-in -my-1 -ml-2 grid h-9 w-9 place-items-center font-display text-lg font-black leading-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[var(--color-pop)]"
                >
                  ×
                </button>
              )}
              <button
                type="submit"
                disabled={!newTitle.trim() || addBusy || !dueReady(newDue)}
                className="press label text-[0.6rem] bg-[var(--color-ink)] text-[var(--color-cream)] px-2.5 py-1.5 ml-auto shrink-0 disabled:opacity-40"
              >
                {addBusy ? "…" : "ekle"}
              </button>
            </div>
          </form>
        )}

        {tasksLoading ? (
          <p className="label text-[0.65rem] text-[var(--color-muted)] px-1">yükleniyor…</p>
        ) : !tasksConfigured ? (
          <p className="label text-[0.62rem] text-[var(--color-muted)] px-1 leading-relaxed">
            ▸ Google Tasks bağlı değil
          </p>
        ) : tasks.length === 0 ? (
          <p className="brut-sm bg-[var(--color-cream)] px-3 py-3 label text-[0.68rem]">
            tüm görevler tamam ✓
          </p>
        ) : (
          <div className="flex flex-col gap-2 max-h-[70vh] overflow-y-auto pr-1 pb-1 *:shrink-0">
            {tasks.map((task) =>
              editingTaskId === task.id ? (
                <form
                  key={task.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveTask(task.id);
                  }}
                  className="drop brut-sm bg-[var(--color-cream)] p-2.5"
                >
                  <label
                    htmlFor={`task-title-${task.id}`}
                    className="label block text-[0.58rem] font-bold text-[var(--color-pop-deep)]"
                  >
                    görevi düzenle
                  </label>
                  <textarea
                    id={`task-title-${task.id}`}
                    autoFocus
                    value={editTitle}
                    onChange={(e) => {
                      setEditTitle(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = `${e.target.scrollHeight}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") cancelEditingTask();
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        saveTask(task.id);
                      }
                    }}
                    disabled={editBusy}
                    maxLength={500}
                    rows={1}
                    className="mt-1.5 min-h-11 w-full border-2 border-[var(--color-ink)] bg-[var(--color-cream-2)] px-2.5 py-2.5 font-body text-base outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-pop)] focus-visible:ring-offset-2 resize-none overflow-hidden"
                  />
                  <p className="label mt-2.5 text-[0.58rem] font-bold text-[var(--color-pop-deep)]">
                    son tarih
                  </p>
                  <DuePicker
                    value={editDue}
                    today={state.today}
                    empty="+ tarih seç"
                    disabled={editBusy}
                    // Var olan tarih kaldırılamaz, yalnız değişir: boşaltılırsa eskisine döner.
                    onChange={(due) => setEditDue(due || editDueOrig)}
                    className="mt-1.5 min-h-11 px-3 text-[0.68rem] font-bold"
                  />
                  <label
                    htmlFor={`task-notes-${task.id}`}
                    className="label mt-2.5 block text-[0.58rem] font-bold text-[var(--color-pop-deep)]"
                  >
                    açıklama
                  </label>
                  <textarea
                    id={`task-notes-${task.id}`}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") cancelEditingTask();
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        saveTask(task.id);
                      }
                    }}
                    disabled={editBusy}
                    maxLength={8192}
                    rows={editNotes.split("\n").length > 4 ? 10 : 4}
                    placeholder="açıklama yok"
                    className="mt-1.5 w-full border-2 border-[var(--color-ink)] bg-[var(--color-cream-2)] px-2.5 py-2.5 font-body text-base leading-snug outline-none placeholder:text-[var(--color-muted)] focus-visible:ring-2 focus-visible:ring-[var(--color-pop)] focus-visible:ring-offset-2 resize-none overflow-y-auto"
                  />
                  {editError && (
                    <p role="alert" className="mt-2 text-sm font-semibold text-[var(--color-pop-deep)]">
                      {editError}
                    </p>
                  )}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={cancelEditingTask}
                      disabled={editBusy}
                      className="press min-h-11 border-2 border-[var(--color-ink)] bg-[var(--color-cream)] px-3 label text-[0.62rem] font-bold disabled:opacity-40"
                    >
                      vazgeç
                    </button>
                    <button
                      type="submit"
                      disabled={!editTitle.trim() || editBusy || !dueReady(editDue)}
                      className="press min-h-11 border-2 border-[var(--color-ink)] bg-[var(--color-pop)] px-3 label text-[0.62rem] font-bold disabled:opacity-40"
                    >
                      {editBusy ? "kaydediliyor…" : "kaydet"}
                    </button>
                  </div>
                </form>
              ) : (
                <div
                  key={task.id}
                  className={`brut-sm bg-[var(--color-cream)] flex items-stretch overflow-hidden ${
                    taskBusy === task.id ? "opacity-50" : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => completeTask(task.id)}
                    disabled={taskBusy !== null || editBusy}
                    aria-label={`${task.title} görevini tamamla`}
                    className="w-12 min-h-12 shrink-0 grid place-items-center transition-colors active:bg-[var(--color-cream-2)] disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[var(--color-pop)]"
                  >
                    <span aria-hidden="true" className="w-5 h-5 border-2 border-[var(--color-ink)] shrink-0" />
                  </button>
                  <div className="flex min-w-0 flex-1 flex-col items-start justify-center py-1.5 pr-2.5">
                    <TaskTitle title={task.title} />
                    {(task.due || task.notes) && (
                      <div
                        className={`flex flex-wrap items-center gap-x-1.5 ${task.notes ? "-mb-1" : "mt-1"}`}
                      >
                        {task.due && (
                          <span
                            className={`label px-1.5 py-1 text-[0.58rem] font-bold ${
                              task.due < state.today
                                ? "bg-[var(--color-pop-pale)]"
                                : "bg-[var(--color-cream-2)]"
                            }`}
                          >
                            {task.due < state.today ? "gecikti · " : ""}
                            {fmtDue(task.due, state.today)}
                          </span>
                        )}
                        {task.notes && (
                          <button
                            type="button"
                            onClick={(e) => openNote(task.id, e.currentTarget)}
                            aria-label={`${task.title} açıklamasını aç`}
                            className="group flex min-h-9 items-center focus-visible:outline-none"
                          >
                            <span className="label inline-flex items-center gap-1.5 bg-[var(--color-ink)] px-2 py-1 text-[0.58rem] font-bold text-[var(--color-cream)] transition-transform duration-100 group-active:translate-y-px group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[var(--color-pop)]">
                              <span aria-hidden="true" className="h-1.5 w-1.5 bg-[var(--color-pop)]" />
                              {noteBadge(task.notes)}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => startEditingTask(task)}
                    disabled={taskBusy !== null || editBusy}
                    aria-label={`${task.title} görevini düzenle`}
                    className="press w-12 min-h-12 shrink-0 grid place-items-center border-l-2 border-[var(--color-ink)] bg-[var(--color-cream-2)] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[var(--color-pop)]"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.25"
                      strokeLinecap="square"
                      strokeLinejoin="miter"
                      className="h-5 w-5"
                    >
                      <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
                      <path d="m13.5 6.5 4 4" />
                    </svg>
                  </button>
                </div>
              )
            )}
          </div>
        )}
      </section>

      {/* ————— İSTATİSTİK ————— */}
      <section className="rise mb-8" style={{ animationDelay: "180ms" }}>
        <Band>istatistik // bu ay</Band>
        <p className="font-display font-extrabold text-[0.95rem] uppercase mb-2.5">Bu ay tamamlanma</p>
        <MonthBars habits={state.habits} />
        <p className="font-display font-extrabold text-[0.95rem] uppercase mb-2.5 mt-5">
          Günün hangi saatinde
        </p>
        <TimeBars habits={state.habits} />
      </section>

      {/* ————— TUTARLILIK (ısı haritası) ————— */}
      <section className="rise mb-8" style={{ animationDelay: "240ms" }}>
        <Band>tutarlılık // koyu = çok alışkanlık</Band>
        <div className="brut-sm bg-[var(--color-cream)] p-3">
          <HeatMap cells={state.heatmap} total={state.heatMax} />
        </div>
      </section>

      {/* ————— GEÇMİŞ + AYARLAR ————— */}
      <Link
        href="/gecmis"
        className="press brut-sm bg-[var(--color-ink)] text-[var(--color-cream)] flex items-center justify-between px-4 py-3 mb-3"
      >
        <span className="font-display font-extrabold uppercase text-sm">Geçmiş // gör & düzenle</span>
        <span className="font-mono text-[var(--color-pop)]">→</span>
      </Link>
      <Link
        href="/ayarlar"
        className="press brut-sm bg-[var(--color-cream)] flex items-center justify-between px-4 py-3 mb-6"
      >
        <span className="font-display font-extrabold uppercase text-sm">Alışkanlıkları düzenle</span>
        <span className="font-mono">→</span>
      </Link>

      <p className="label text-[0.55rem] text-[var(--color-muted)] text-center">
        alışkanlık takibi — brutalist
      </p>
      </div>
    </main>
  );
}
