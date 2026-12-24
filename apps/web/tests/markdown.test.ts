import { describe, expect, it } from "vitest";
import { parseInlineTokens, parseMarkdownBlocks } from "../src/components/ChatMarkdown";

describe("ChatMarkdown Parser", () => {
  it("parses headings, bullet lists, numbered lists, and paragraphs", () => {
    const blocks = parseMarkdownBlocks(
      [
        "### Top Picks",
        "",
        "- **Mysore Masala Dosa** ₹343",
        "- **Rava Idli** ₹180",
        "",
        "1. Add to cart",
        "2. Preview order",
        "",
        "Enjoy your meal!",
      ].join("\n"),
    );

    expect(blocks).toEqual([
      { type: "heading", level: 3, text: "Top Picks" },
      { type: "ul", items: ["**Mysore Masala Dosa** ₹343", "**Rava Idli** ₹180"] },
      { type: "ol", items: ["Add to cart", "Preview order"] },
      { type: "paragraph", text: "Enjoy your meal!" },
    ]);
  });

  it("tokenizes bold text, inline code, and rupee prices safely", () => {
    const tokens = parseInlineTokens("Order **Dosa** (`D0001`) for ₹343.");
    expect(tokens).toEqual([
      { type: "text", value: "Order " },
      { type: "bold", value: "Dosa" },
      { type: "text", value: " (" },
      { type: "code", value: "D0001" },
      { type: "text", value: ") for " },
      { type: "price", value: "₹343" },
      { type: "text", value: "." },
    ]);
  });
});
