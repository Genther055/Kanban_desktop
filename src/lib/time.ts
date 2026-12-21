export function formatTimeShort(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString("uk-UA", {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (isSameDay(d, now)) {
    return time;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(d, yesterday)) {
    return `Вчора ${time}`;
  }

  const date = d.toLocaleDateString("uk-UA", {
    day: "2-digit",
    month: "2-digit",
  });
  return `${date} ${time}`;
}

export function formatFullDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDuration(
  startIso: string | null,
  endIso?: string | null
): string {
  if (!startIso) return "";
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  return formatMsDuration(Math.max(0, end - start));
}

export function formatMsDuration(ms: number): string {
  const diffMin = Math.max(0, Math.round(ms / 60_000));
  if (diffMin < 1) return "< 1 хв";
  if (diffMin < 60) return `${diffMin} хв`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) {
    return mins > 0 ? `${hours} год ${mins} хв` : `${hours} год`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} д ${remHours} год` : `${days} д`;
}

export function getNetWorkMs(task: {
  started_at: string | null;
  created_at: string;
  completed_at?: string | null;
  paused_at?: string | null;
  paused_total_ms?: number;
}): number {
  const startIso = task.started_at || task.created_at;
  const startMs = new Date(startIso).getTime();
  const endMs = task.completed_at
    ? new Date(task.completed_at).getTime()
    : task.paused_at
      ? new Date(task.paused_at).getTime()
      : Date.now();
  const gross = Math.max(0, endMs - startMs);
  return Math.max(0, gross - (task.paused_total_ms || 0));
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isTodayIso(iso: string): boolean {
  return isSameDay(new Date(iso), new Date());
}

export const ARCHIVE_AFTER_MS = 24 * 60 * 60 * 1000; // 24 години

export function isTaskArchived(task: {
  status: string;
  completed_at?: string | null;
  updated_at?: string | null;
}): boolean {
  if (task.status !== "done") return false;
  const finishedIso = task.completed_at || task.updated_at;
  if (!finishedIso) return false;
  return Date.now() - new Date(finishedIso).getTime() > ARCHIVE_AFTER_MS;
}

export const ONLINE_THRESHOLD_MS = 90_000; // 1.5 хвилини

export function isUserOnline(lastSeenAt?: string | null): boolean {
  if (!lastSeenAt) return false;
  const diff = Date.now() - new Date(lastSeenAt).getTime();
  return diff >= -15_000 && diff <= ONLINE_THRESHOLD_MS;
}

export function formatPresenceLabel(lastSeenAt?: string | null): {
  online: boolean;
  label: string;
} {
  if (!lastSeenAt) {
    return { online: false, label: "Ще не заходив(ла) в систему" };
  }
  const diffMs = Date.now() - new Date(lastSeenAt).getTime();
  if (diffMs <= ONLINE_THRESHOLD_MS) {
    return { online: true, label: "У мережі · зараз на дошці" };
  }
  const exactTime = formatTimeShort(lastSeenAt);
  const diffMin = Math.max(1, Math.floor(diffMs / 60_000));
  if (diffMin < 60) {
    return { online: false, label: `Був(ла) ${diffMin} хв тому (${exactTime})` };
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return {
      online: false,
      label: `Був(ла) ${diffHours} год тому (${exactTime})`,
    };
  }
  return { online: false, label: `Був(ла) ${exactTime}` };
}
