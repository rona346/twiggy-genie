"use client";

import { useEffect, useRef, useState } from "react";
import {
  clearChatHistory,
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
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(0);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    const saved = loadChatHistory(userKey);
    loadedKeyRef.current = userKey;
    setMessages(saved);
  }, [userKey]);

  const handleConfirmClear = () => {
    generationRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    clearChatHistory(userKey);
    setMessages([]);
    setInput("");
    setStreaming(false);
    setConfirmingClear(false);
  };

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

    const currentGen = generationRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    const nextHistory = [...messages, { role: "user" as const, content: text }];
    commitMessages([...nextHistory, { role: "assistant", content: "", tools: [] }]);
    setInput("");
    setStreaming(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (generationRef.current !== currentGen) return;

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
        if (done || generationRef.current !== currentGen) break;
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

      if (shouldRefreshCart && generationRef.current === currentGen) {
        await onCartMutated();
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
    } finally {
      if (generationRef.current === currentGen) {
        abortRef.current = null;
        setStreaming(false);
      }
    }
  };

  return (
    <section className="flex h-[calc(100vh-140px)] flex-col rounded-2xl border border-neutral-200 bg-white">
      <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
        <div>
          <h2 className="text-base font-semibold text-neutral-900">Twiggy Genie Assistant</h2>
          <p className="text-xs text-neutral-500">
            Connected via remote MCP tools · explicit confirmation required before ordering
          </p>
        </div>
        {!confirmingClear ? (
          <button
            type="button"
            disabled={messages.length === 0 && !streaming}
            onClick={() => setConfirmingClear(true)}
            aria-label="Clear chat"
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="M3 6h18" />
              <path d="M8 6V4h8v2" />
              <path d="M19 6l-1 14H6L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
            </svg>
            Clear Chat
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-neutral-600">Clear messages?</span>
            <button
              type="button"
              onClick={() => setConfirmingClear(false)}
              className="rounded-lg border border-neutral-300 px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClear}
              className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
            >
              Clear Chat
            </button>
          </div>
        )}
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
