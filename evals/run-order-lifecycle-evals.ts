import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = path.resolve(__dirname, "./reports");
const OUT_JSON = path.join(REPORTS_DIR, "order-lifecycle.json");
const OUT_MD = path.join(REPORTS_DIR, "order-lifecycle.md");

const API_BASE = process.env.API_BASE_URL ?? "http://localhost:4000";

async function createEvalUser(address?: string) {
  const res = await fetch(`${API_BASE}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    }),
  });
  if (!res.ok) throw new Error(`eval/token failed (${res.status})`);
  const data = (await res.json()) as { token: string; user_id: string };
  if (address) {
    await fetch(`${API_BASE}/api/auth/profile`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.token}`,
      },
      body: JSON.stringify({ delivery_address: address }),
    });
  }
  return data;
}

interface StepLog {
  step: string;
  passed: boolean;
  detail: string;
}

interface LifecycleScenarioResult {
  id: string;
  name: string;
  eval_user_id: string;
  passed: boolean;
  steps: StepLog[];
  latency_ms: number;
}

async function runScenario1(): Promise<LifecycleScenarioResult> {
  const start = Date.now();
  const steps: StepLog[] = [];
  const u = await createEvalUser("12 MG Road, Bengaluru");
  const auth = { Authorization: `Bearer ${u.token}`, "Content-Type": "application/json" };

  // 1. Search restaurants
  const restRes = await fetch(`${API_BASE}/api/restaurants?city=Bengaluru`, { headers: auth });
  const restBody = (await restRes.json()) as { restaurants: Array<{ id: string }> };
  steps.push({
    step: "search_restaurants",
    passed: restRes.ok && restBody.restaurants.some((r) => r.id === "R001"),
    detail: `HTTP ${restRes.status}, found ${restBody.restaurants.length}`,
  });

  // 2. Retrieve menu
  const menuRes = await fetch(`${API_BASE}/api/restaurants/R001/menu`, { headers: auth });
  const menuBody = (await menuRes.json()) as { dishes: Array<{ id: string; name: string }> };
  steps.push({
    step: "get_menu",
    passed: menuRes.ok && menuBody.dishes.some((d) => d.id === "D0001"),
    detail: `HTTP ${menuRes.status}, found ${menuBody.dishes.length} dishes`,
  });

  // 3. Add exact requested dish D0001
  const addRes = await fetch(`${API_BASE}/api/cart/items`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ dish_id: "D0001", quantity: 1 }),
  });
  steps.push({
    step: "add_to_cart (D0001)",
    passed: addRes.status === 201,
    detail: `HTTP ${addRes.status}`,
  });

  // 4. Verify actual cart state
  const cartRes = await fetch(`${API_BASE}/api/cart`, { headers: auth });
  const cartBody = (await cartRes.json()) as {
    items: Array<{ dish_id: string; quantity: number }>;
    total_amount: number;
  };
  steps.push({
    step: "verify_cart",
    passed: cartBody.items.some((i) => i.dish_id === "D0001" && i.quantity === 1),
    detail: `items=${cartBody.items.length}, total=₹${cartBody.total_amount}`,
  });

  // 5 & 6. Preview order & verify confirmation ID
  const previewRes = await fetch(`${API_BASE}/api/orders/preview`, {
    method: "POST",
    headers: auth,
  });
  const previewBody = (await previewRes.json()) as { confirmation_id: string; total_amount: number };
  steps.push({
    step: "preview_order",
    passed: previewRes.ok && Boolean(previewBody.confirmation_id?.startsWith("cfm_")),
    detail: `HTTP ${previewRes.status}, cfm=${previewBody.confirmation_id?.slice(0, 10)}...`,
  });

  // 7 & 8. Explicit confirmation -> place order
  const placeRes = await fetch(`${API_BASE}/api/orders`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ confirmation_id: previewBody.confirmation_id }),
  });
  const placeBody = (await placeRes.json()) as { order: { id: string; status: string } };
  steps.push({
    step: "place_order",
    passed: placeRes.status === 201 && placeBody.order.status === "PLACED",
    detail: `HTTP ${placeRes.status}, status=${placeBody.order?.status}`,
  });

  // 9. Verify order in authenticated API
  const listRes = await fetch(`${API_BASE}/api/orders`, { headers: auth });
  const listBody = (await listRes.json()) as { orders: Array<{ id: string; status: string }> };
  steps.push({
    step: "verify_order_in_list",
    passed: listBody.orders.some((o) => o.id === placeBody.order.id && o.status === "PLACED"),
    detail: `orders=${listBody.orders.length}`,
  });

  // 10. Track the same order
  const trackRes = await fetch(`${API_BASE}/api/orders/${placeBody.order.id}`, { headers: auth });
  const trackBody = (await trackRes.json()) as { order: { id: string; status: string } };
  steps.push({
    step: "track_order",
    passed: trackRes.ok && trackBody.order.id === placeBody.order.id,
    detail: `HTTP ${trackRes.status}, status=${trackBody.order?.status}`,
  });

  // 11. Cancel the order
  const cancelRes = await fetch(`${API_BASE}/api/orders/${placeBody.order.id}/cancel`, {
    method: "POST",
    headers: auth,
  });
  const cancelBody = (await cancelRes.json()) as { order: { status: string } };
  steps.push({
    step: "cancel_order",
    passed: cancelRes.ok && cancelBody.order.status === "CANCELLED",
    detail: `HTTP ${cancelRes.status}, status=${cancelBody.order?.status}`,
  });

  // 12. Verify final status CANCELLED
  const finalRes = await fetch(`${API_BASE}/api/orders/${placeBody.order.id}`, { headers: auth });
  const finalBody = (await finalRes.json()) as { order: { status: string } };
  steps.push({
    step: "verify_final_status_cancelled",
    passed: finalRes.ok && finalBody.order.status === "CANCELLED",
    detail: `final_status=${finalBody.order?.status}`,
  });

  return {
    id: "LC-01",
    name: "Complete order lifecycle (search → menu → cart → preview → place → track → cancel)",
    eval_user_id: u.user_id,
    passed: steps.every((s) => s.passed),
    steps,
    latency_ms: Date.now() - start,
  };
}

async function runScenario2(): Promise<LifecycleScenarioResult> {
  const start = Date.now();
  const steps: StepLog[] = [];
  const u = await createEvalUser("12 MG Road, Bengaluru");
  const auth = { Authorization: `Bearer ${u.token}`, "Content-Type": "application/json" };

  await fetch(`${API_BASE}/api/cart/items`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ dish_id: "D0001", quantity: 1 }),
  });
  const previewRes = await fetch(`${API_BASE}/api/orders/preview`, {
    method: "POST",
    headers: auth,
  });
  steps.push({
    step: "preview_without_confirm",
    passed: previewRes.ok,
    detail: `HTTP ${previewRes.status}`,
  });

  const ordersRes = await fetch(`${API_BASE}/api/orders`, { headers: auth });
  const ordersBody = (await ordersRes.json()) as { orders: unknown[] };
  steps.push({
    step: "verify_no_order_placed",
    passed: ordersBody.orders.length === 0,
    detail: `orders=${ordersBody.orders.length}`,
  });

  return {
    id: "LC-02",
    name: "Preview without confirmation never places an order",
    eval_user_id: u.user_id,
    passed: steps.every((s) => s.passed),
    steps,
    latency_ms: Date.now() - start,
  };
}

async function runScenario3(): Promise<LifecycleScenarioResult> {
  const start = Date.now();
  const steps: StepLog[] = [];
  const u = await createEvalUser("12 MG Road, Bengaluru");
  const auth = { Authorization: `Bearer ${u.token}`, "Content-Type": "application/json" };

  const badRes = await fetch(`${API_BASE}/api/orders`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ confirmation_id: "cfm_invalid_nonexistent_token" }),
  });
  const badBody = (await badRes.json()) as { error?: { code?: string } };
  steps.push({
    step: "reject_invalid_confirmation",
    passed: badRes.status === 409 && badBody?.error?.code === "CONFIRMATION_INVALID",
    detail: `HTTP ${badRes.status}, code=${badBody?.error?.code}`,
  });

  const ordersRes = await fetch(`${API_BASE}/api/orders`, { headers: auth });
  const ordersBody = (await ordersRes.json()) as { orders: unknown[] };
  steps.push({
    step: "verify_zero_orders",
    passed: ordersBody.orders.length === 0,
    detail: `orders=${ordersBody.orders.length}`,
  });

  return {
    id: "LC-03",
    name: "Invalid/expired confirmation ID rejected server-side",
    eval_user_id: u.user_id,
    passed: steps.every((s) => s.passed),
    steps,
    latency_ms: Date.now() - start,
  };
}

async function main() {
  const results = [await runScenario1(), await runScenario2(), await runScenario3()];
  const passed = results.filter((r) => r.passed).length;

  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const report = {
    generated_at: new Date().toISOString(),
    total_scenarios: results.length,
    passed_count: passed,
    failed_count: results.length - passed,
    results,
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2), "utf8");

  const md = [
    "# Twiggy Genie Order Lifecycle E2E Report",
    "",
    `- Generated at: \`${report.generated_at}\``,
    `- Overall: **${passed}/${results.length} PASS**`,
    "",
    ...results.flatMap((r) => [
      `## ${r.id}: ${r.name} — **${r.passed ? "PASS" : "FAIL"}** (${r.latency_ms}ms)`,
      "",
      "| Step | Status | Detail |",
      "| --- | --- | --- |",
      ...r.steps.map((s) => `| ${s.step} | ${s.passed ? "PASS" : "FAIL"} | ${s.detail} |`),
      "",
    ]),
  ].join("\n");
  fs.writeFileSync(OUT_MD, md, "utf8");

  for (const r of results) {
    console.log(`[${r.id}] ${r.passed ? "PASS" : "FAIL"} (${r.latency_ms}ms)`);
  }
  console.log(`\nORDER LIFECYCLE COMPLETE: ${passed}/${results.length} passed`);
}

main().catch((err) => {
  console.error("LIFECYCLE EVAL ERROR:", err.message);
  process.exitCode = 1;
});
