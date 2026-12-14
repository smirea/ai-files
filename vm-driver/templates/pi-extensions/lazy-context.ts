import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const isT3 = (name: string) => name.startsWith("mcp__t3-code__");
const isExa = (name: string) => name.startsWith("mcp__exa__");

export default function (pi: ExtensionAPI) {
  function canDiscover() {
    return pi.getActiveTools().includes("tool_search") && pi.getAllTools().some(
      (tool) => tool.name === "tool_search" && /^<?builtin:tool-search>?$/.test(tool.sourceInfo.path),
    );
  }

  let skills = "";
  let hasDocs = false;
  pi.on("before_agent_start", async ({ systemPromptOptions }, ctx) => {
    skills = systemPromptOptions.skills.map((skill) => skill.name).join(", ");
    hasDocs = !systemPromptOptions.customPrompt;
    if (!canDiscover()) return;

    const pending = pi.getPendingNamespaces().find(({ namespace }) => namespace.name === "mcp__exa");
    if (!pending && !pi.getActiveTools().some(isExa)) return;
    const used = new Set<string>();
    for (const entry of ctx.sessionManager.buildContextEntries()) {
      if (entry.type === "message" && entry.message.role === "toolResult" && isExa(entry.message.toolName)) {
        used.add(entry.message.toolName);
      }
    }
    // Pi may restore before Exa connects. Only wait for schemas referenced in retained history.
    if (used.size) {
      await pending?.ready.catch((error) => ctx.ui.notify(`Exa unavailable: ${error.message}`, "warning"));
    }
    const active = new Set(pi.getActiveTools());
    for (const tool of pi.getAllTools()) {
      if (!isExa(tool.name) || tool.exposure !== "deferred") continue;
      if (used.has(tool.name)) active.add(tool.name);
      else active.delete(tool.name);
    }
    pi.setActiveTools([...active]);
  });

  pi.on("tool_result", (event) => {
    if (event.toolName !== "tool_search" || event.isError || !canDiscover()) return;
    const query = String(event.input.query).toLowerCase().replaceAll(/[_-]/g, " ");
    const sections: string[] = [];
    const active = new Set(pi.getActiveTools());
    if (/\b(t3|orchestrat\w*|delegat\w*|subagents?|threads?|task status|task cancel)\b/.test(query)) {
      // T3 registers some tools as direct, which Pi's built-in discovery never returns.
      const names = pi.getAllTools().map((tool) => tool.name).filter(isT3);
      if (names.length) {
        for (const name of names) active.add(name);
        sections.push("t3_code_orchestration");
      }
    }
    if (/\bskills?\b/.test(query) && skills) sections.push("skills");
    if (/\bpi\b/.test(query) && hasDocs) sections.push("docs");
    if (!sections.length) return;

    // BM25 can match "read thread" to "read a webpage". Keep previously loaded tools.
    const details = event.details as { loaded?: string[] } | undefined;
    if (!/\b(exa|web|fetch|url|internet)\b/.test(query)) {
      for (const name of details?.loaded ?? []) {
        if (isExa(name)) active.delete(name);
      }
    }
    pi.setActiveTools([...active]);
    const loaded = details?.loaded?.filter((name) => active.has(name)) ?? [];
    return {
      details: { ...details, loaded, sections },
      content: [{ type: "text", text: `Loaded for the next request: ${[...sections, ...loaded].join(", ")}.` }],
    };
  });

  pi.on("context_with_system", ({ messages }) => {
    if (!canDiscover()) return;
    // Keep the saved transcript intact. Replay discovery only from the current context.
    const loaded = new Set<string>();
    for (const message of messages) {
      if (message.role !== "toolResult") continue;
      if (isT3(message.toolName)) loaded.add("t3_code_orchestration");
      if (message.toolName !== "tool_search" || message.isError) continue;
      const details = message.details as { sections?: string[]; loaded?: string[] } | undefined;
      for (const section of details?.sections ?? []) loaded.add(section);
      if (details?.loaded?.some(isT3)) loaded.add("t3_code_orchestration");
    }

    const showT3 = loaded.has("t3_code_orchestration");
    return {
      messages: messages.map((message) => {
        if (message.role !== "system") return message;
        const sections = { ...message.sections };
        if (sections.docs && !loaded.has("docs")) {
          sections.docs = 'For Pi harness questions, first use tool_search("pi docs").';
        }
        if (sections.skills && skills && !loaded.has("skills")) {
          sections.skills = `Skills: ${skills}. When relevant, use tool_search("skills") and read the matching file.`;
        }
        if (sections.t3_code_orchestration && !showT3) {
          sections.t3_code_orchestration =
            'Before using T3, reading threads, delegating, handling PRs, previews or credentials, use tool_search("t3") for tools and instructions. Delegate only on request.';
        }
        return {
          ...message,
          sections,
          toolsAdded: showT3 ? message.toolsAdded : message.toolsAdded?.filter((tool) => !isT3(tool.name)),
        };
      }),
    };
  });
}
