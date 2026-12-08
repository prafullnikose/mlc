const AVATAR_COLORS = [
  "#00a884",
  "#53bdeb",
  "#e26ab6",
  "#f2a33a",
  "#8b7ff0",
  "#e0605c",
  "#4caf79",
  "#3f8fd2",
];

export function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function initials(name: string): string {
  const cleaned = name.replace(/^@/, "").trim();
  if (!cleaned) {
    return "?";
  }
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function formatClock(ts: number): string {
  const date = new Date(ts);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Time label for a chat list row: clock today, "Yesterday", or a short date. */
export function formatListTime(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ts >= startOfToday) {
    return formatClock(ts);
  }
  if (ts >= startOfToday - 24 * 60 * 60 * 1000) {
    return "Yesterday";
  }
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${String(date.getFullYear()).slice(2)}`;
}
