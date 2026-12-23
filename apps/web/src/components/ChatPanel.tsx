"use client";

import { useEffect, useRef, useState } from "react";
import {
  loadChatHistory,
  saveChatHistory,
  type StoredChatMessage,
} from "@/lib/chat-storage";
import type { ChatEvent } from "@/lib/mcp-agent";

type UiMessage = StoredChatMessage;

interface ChatPanelProps {
  token: string;
  userKey: string;
  onCartMutated: () => Promise<void>;
}

export function ChatPanel({ token, userKey, onCartMutated }: ChatPanelProps) {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const loadedKeyRef = useRef<string | null>(null);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);

  useEffect(() => {
    const saved = loadChatHistory(userKey);
    loadedKeyRef.current = userKey;
    setMessages(saved);
  }, [userKey]);

  const commitMessages = (updater: UiMessage[] | ((prev: UiMessage[]) => UiMessage[])) => {
    setMessages((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next.length > 0) {
        loadedKeyRef.current = userKey;
        saveChatHistory(userKey, next);
      }
      return next;
    });
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;

    const nextHistory = [...messages, { role: "user" as const, content: text }];
    commitMessages([...nextHistory, { role: "assistant", content: "", tools: [] }]);
    setInput("");
    setStreaming(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok || !res.body) {
        const errText = `Chat error (${res.status})`;
        commitMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = { role: "assistant", content: errText };
          return copy;
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let shouldRefreshCart = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as ChatEvent;

          if (event.type === "tool_start") {
            commitMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last) {
                copy[copy.length - 1] = {
                  ...last,
                  tools: [...(last.tools ?? []), { name: event.name, status: "running" }],
                };
              }
              return copy;
            });
          } else if (event.type === "tool_result") {
            if (["add_to_cart", "place_order", "cancel_order"].includes(event.name)) {
              shouldRefreshCart = true;
            }
            commitMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last && last.tools) {
                const updatedTools = last.tools.map((t) =>
                  t.name === event.name && t.status === "running"
                    ? {
                        ...t,
                        status: event.isError ? ("error" as const) : ("done" as const),
                        summary: event.result.slice(0, 180),
                      }
                    : t,
                );
                copy[copy.length - 1] = { ...last, tools: updatedTools };
              }
              return copy;
            });
          } else if (event.type === "delta") {
            commitMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last) {
                copy[copy.length - 1] = { ...last, content: last.content + event.text };
              }
              return copy;
            });
          } else if (event.type === "error") {
            commitMessages((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last) {
                copy[copy.length - 1] = {
                  ...last,
                  content: last.content || `Error: ${event.message}`,
                };
              }
              return copy;
            });
          }
        }
      }

      if (shouldRefreshCart) {
        await onCartMutated();
      }
    } finally {
      setStreaming(false);
    }
  };

  return (
    <section className="flex h-[calc(100vh-140px)] flex-col rounded-2xl border border-neutral-200 bg-white">
      <div className="border-b border-neutral-200 px-4 py-3">
        <h2 className="text-base font-semibold text-neutral-900">Twiggy Genie Assistant</h2>
        <p className="text-xs text-neutral-500">
          Connected via remote MCP tools · explicit confirmation required before ordering
        </p>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="py-12 text-center text-sm text-neutral-500">
            Try: &ldquo;Find me a spicy veg dinner under ₹300 in Bengaluru&rdquo;
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
          >
            {m.tools && m.tools.length > 0 && (
              <div className="mb-1.5 flex flex-wrap gap-1.5">
                {m.tools.map((t, ti) => (
                  <span
                    key={ti}
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      t.status === "running"
                        ? "bg-blue-50 text-blue-700"
                        : t.status === "error"
                          ? "bg-red-50 text-red-700"
                          : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {t.name}: {t.status}
                  </span>
                ))}
              </div>
            )}
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${
                m.role === "user"
                  ? "bg-orange-600 text-white"
                  : "bg-neutral-100 text-neutral-900"
              }`}
            >
              {m.content || (streaming && i === messages.length - 1 ? "Thinking..." : "")}
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={sendMessage} className="flex gap-2 border-t border-neutral-200 p-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Twiggy Genie for food recommendations..."
          disabled={streaming}
          className="flex-1 rounded-xl border border-neutral-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={streaming || !input.trim()}
          className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
        >
          {streaming ? "..." : "Send"}
        </button>
      </form>
    </section>
  );
}
