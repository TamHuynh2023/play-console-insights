import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const hookPath = fileURLToPath(
  new URL("../../plugins/play-console-insights/hooks/confirm-write.mjs", import.meta.url),
);

type HookOutput = {
  hookSpecificOutput: {
    hookEventName: string;
    permissionDecision: string;
    permissionDecisionReason: string;
  };
};

const REVIEW_TOOL =
  "mcp__plugin_play-console-insights_play-console-insights__review_reply";
const ROLLOUT_TOOL =
  "mcp__plugin_play-console-insights_play-console-insights__rollout_update";
const FALLBACK = "Confirm this Play Console write action.";

function run(payload: unknown): { status: number | null; stdout: string; stderr: string } {
  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  const result = spawnSync(process.execPath, [hookPath], { input, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function reason(payload: unknown): string {
  const result = run(payload);
  expect(result.status).toBe(0);
  const parsed = JSON.parse(result.stdout) as HookOutput;
  expect(parsed.hookSpecificOutput).toMatchObject({
    hookEventName: "PreToolUse",
    permissionDecision: "ask",
  });
  return parsed.hookSpecificOutput.permissionDecisionReason;
}

describe("confirm-write hook", () => {
  it("summarizes a review reply", () => {
    expect(
      reason({
        tool_name: REVIEW_TOOL,
        tool_input: {
          app: "com.example.app",
          reviewId: "review-1",
          text: "Thanks for the feedback!",
        },
      }),
    ).toBe(
      'Post this public reply to review review-1 on com.example.app: "Thanks for the feedback!"',
    );
  });

  it("uses the default app and truncates the text at 120 characters", () => {
    const text = "x".repeat(200);
    expect(
      reason({
        tool_name: REVIEW_TOOL,
        tool_input: { reviewId: "review-2", text },
      }),
    ).toBe(`Post this public reply to review review-2 on default app: "${"x".repeat(120)}"`);
  });

  it("summarizes a set_fraction rollout update", () => {
    expect(
      reason({
        tool_name: ROLLOUT_TOOL,
        tool_input: {
          app: "com.example.app",
          track: "production",
          action: "set_fraction",
          fraction: 0.2,
        },
      }),
    ).toBe("Change the production rollout of com.example.app: set_fraction to 20%");
  });

  it("summarizes a halt rollout update", () => {
    expect(
      reason({
        tool_name: ROLLOUT_TOOL,
        tool_input: { app: "com.example.app", track: "beta", action: "halt" },
      }),
    ).toBe("Change the beta rollout of com.example.app: halt");
  });

  it("falls back for an unknown tool", () => {
    expect(
      reason({
        tool_name: "mcp__plugin_play-console-insights_play-console-insights__apps_list",
        tool_input: {},
      }),
    ).toBe(FALLBACK);
  });

  it("falls back for unparsable input", () => {
    expect(reason("{not json")).toBe(FALLBACK);
  });
});
