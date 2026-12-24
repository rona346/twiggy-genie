import type { DishCardData, RestaurantCardData } from "@/components/ToolResultCards";

export interface StoredToolActivity {
  name: string;
  status: "running" | "done" | "error";
  summary?: string;
  restaurants?: RestaurantCardData[];
  dishes?: DishCardData[];
}

export interface StoredChatMessage {
  role: "user" | "assistant";
  content: string;
  tools?: StoredToolActivity[];
}

const CHAT_KEY_PREFIX = "twiggy_genie_chat_v1:";
const MAX_STORED_MESSAGES = 100;

function getKey(userKey: string): string {
  return `${CHAT_KEY_PREFIX}${encodeURIComponent(userKey)}`;
}

export function loadChatHistory(userKey: string): StoredChatMessage[] {
  if (typeof window === "undefined" || !userKey) return [];
  try {
    const raw = window.localStorage.getItem(getKey(userKey));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is StoredChatMessage =>
        Boolean(m) &&
        typeof m === "object" &&
        ((m as StoredChatMessage).role === "user" ||
          (m as StoredChatMessage).role === "assistant") &&
        typeof (m as StoredChatMessage).content === "string",
    );
  } catch {
    return [];
  }
}

export function saveChatHistory(userKey: string, messages: StoredChatMessage[]): void {
  if (typeof window === "undefined" || !userKey) return;
  try {
    const trimmed = messages.slice(-MAX_STORED_MESSAGES).map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.tools && m.tools.length > 0 ? { tools: m.tools } : {}),
    }));
    window.localStorage.setItem(getKey(userKey), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota / privacy mode errors gracefully.
  }
}

export function clearChatHistory(userKey: string): void {
  if (typeof window === "undefined" || !userKey) return;
  try {
    window.localStorage.removeItem(getKey(userKey));
  } catch {
    // Ignore storage errors gracefully.
  }
}
