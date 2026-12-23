import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearChatHistory,
  loadChatHistory,
  saveChatHistory,
} from "../src/lib/chat-storage";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
}

describe("Chat History Persistence", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: createMemoryStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("restores ordered messages and tool execution results across refresh", () => {
    const history = [
      { role: "user" as const, content: "Track my latest order" },
      {
        role: "assistant" as const,
        content: "Your order R001 is PLACED.",
        tools: [{ name: "track_order", status: "done" as const, summary: "PLACED" }],
      },
    ];
    saveChatHistory("alice@example.com", history);
    expect(loadChatHistory("alice@example.com")).toEqual(history);
  });

  it("isolates chat history between different users", () => {
    saveChatHistory("alice@example.com", [{ role: "user", content: "Alice private message" }]);
    saveChatHistory("bob@example.com", [{ role: "user", content: "Bob private message" }]);

    expect(loadChatHistory("alice@example.com")[0]?.content).toBe("Alice private message");
    expect(loadChatHistory("bob@example.com")[0]?.content).toBe("Bob private message");

    clearChatHistory("alice@example.com");
    expect(loadChatHistory("alice@example.com")).toEqual([]);
    expect(loadChatHistory("bob@example.com")).toHaveLength(1);
  });

  it("handles corrupted storage gracefully without throwing", () => {
    window.localStorage.setItem("twiggy_genie_chat_v1:bad%40example.com", "{not-json");
    expect(loadChatHistory("bad@example.com")).toEqual([]);
  });

  it("does not lose history on simulated reload when the same userKey restores", () => {
    saveChatHistory("user@example.com", [
      { role: "user", content: "Order masala dosa" },
      {
        role: "assistant",
        content: "Added Masala Dosa to your cart.",
        tools: [{ name: "add_to_cart", status: "done", summary: "D0001" }],
      },
    ]);
    // Simulate reload: fresh load with same userKey restores both messages and tools
    const restored = loadChatHistory("user@example.com");
    expect(restored).toHaveLength(2);
    expect(restored[1]?.tools?.[0]?.name).toBe("add_to_cart");
  });

  it("clears only the current user's chat history without touching session token", () => {
    window.localStorage.setItem("twiggy_genie_session_token", "tok_keep_me");
    saveChatHistory("user@example.com", [{ role: "user", content: "Hello" }]);
    saveChatHistory("other@example.com", [{ role: "user", content: "Other user chat" }]);

    clearChatHistory("user@example.com");

    expect(loadChatHistory("user@example.com")).toEqual([]);
    expect(loadChatHistory("other@example.com")).toHaveLength(1);
    expect(window.localStorage.getItem("twiggy_genie_session_token")).toBe("tok_keep_me");
  });
});
