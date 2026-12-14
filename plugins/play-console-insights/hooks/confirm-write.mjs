const FALLBACK = "Confirm this Play Console write action.";

function isRecord(value) {
  return typeof value === "object" && value !== null;
}

function toolName(name) {
  if (typeof name !== "string") {
    return "";
  }
  const parts = name.split("__");
  return parts[parts.length - 1] ?? "";
}

function appLabel(input) {
  const app = input.app;
  return typeof app === "string" && app.trim() !== "" ? app.trim() : "default app";
}

function percentLabel(fraction) {
  if (typeof fraction !== "number" || !Number.isFinite(fraction)) {
    return "";
  }
  return ` to ${Number((fraction * 100).toFixed(2))}%`;
}

function summaryFor(name, input) {
  if (name === "review_reply") {
    const reviewId = typeof input.reviewId === "string" ? input.reviewId : "unknown";
    const text = typeof input.text === "string" ? input.text : "";
    return `Post this public reply to review ${reviewId} on ${appLabel(input)}: "${text.slice(0, 120)}"`;
  }
  if (name === "rollout_update") {
    const track = typeof input.track === "string" && input.track !== "" ? input.track : "production";
    const action = typeof input.action === "string" ? input.action : "unknown";
    const fraction = action === "set_fraction" ? percentLabel(input.fraction) : "";
    return `Change the ${track} rollout of ${appLabel(input)}: ${action}${fraction}`;
  }
  return FALLBACK;
}

let raw = "";
for await (const chunk of process.stdin) {
  raw += chunk;
}

let summary = FALLBACK;
try {
  const parsed = JSON.parse(raw);
  if (isRecord(parsed)) {
    const input = isRecord(parsed.tool_input) ? parsed.tool_input : {};
    summary = summaryFor(toolName(parsed.tool_name), input);
  }
} catch {
  summary = FALLBACK;
}

process.stdout.write(
  `${JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: summary,
    },
  })}\n`,
);
