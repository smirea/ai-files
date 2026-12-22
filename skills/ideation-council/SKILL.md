---
name: ideation-council
description: Convene four independent model families in T3 Code for diverse, researched ideas. Use when the user asks for ideation-council, a creative council, or independent perspectives for an open-ended idea search.
---

# Ideation council

Give the council the actual decision to make, who it serves, the user’s constraints and what would make a suggestion worth pursuing. Include the relevant context in each assignment since a T3 delegate starts with only its task.

<!-- codex/gpt-6-3-astra (persistent). When the user wants fresh ideas after sharing lukewarm examples, showing those examples up front tends to anchor every member on the same words. -->
When the user wants to avoid anchoring, keep earlier suggestions and rankings out of the first pass. Translate feedback into broad qualities to explore, leaving one member free to challenge that interpretation. For a later vote, shuffle the choices independently and collect first impressions before revealing the stories behind them. Weigh the results against the strength of the user’s actual feedback.

<!-- codex/gpt-6-3-astra (persistent). The user chose these four models at high reasoning and Fast mode for Grok to get independent creative perspectives when invoking this council. -->
Use these four seats unless the user changes the lineup. Resolve the model options against T3 Code’s orchestrator capabilities for this thread. These are the working T3 targets. The last column goes in `target.options`.

| Seat | Provider instance | Model | Options |
| --- | --- | --- | --- |
| Opus 5.6 | `claudeAgent` | `claude-opus-5-6` | `{"effort":"high"}` |
| Neon | `antigravity` | `gemini-4-neon` | `{"thought_level":"high"}` |
| Grok Fast | `cursor` | `grok-4.7` | `{"reasoning_effort":"high","fastMode":true}` |
| Astra 6.3 | `codex` | `gpt-6.3-astra` | `{"reasoningEffort":"high"}` |

Use one asynchronous `delegate_task` per seat. Give them the same central question and different starting points chosen for this problem. Keep the first passes independent. For example, have one study the audience’s language, another the mechanism, another the cultural history and another surprising precedents. Vary those starting points as needed. If a seat is unavailable, identify it without silently substituting a different model.

Ask each member to propose original ideas, explain why its favorites work and name the strongest objection to each. Where research matters, have them read real sources, link them and distinguish findings from invention. Use separate outputs when saving work. Coordinate shared checks once the suggestions are gathered.

Merge duplicates while retaining useful differences in meaning. Apply the same criteria to all four sets, verify the facts the recommendation relies on and look for a promising outlier as well as agreement. If a weakness recurs, send that specific finding back for a focused revision. Give the user a ranked, reasoned selection and make any important trade-offs or unresolved checks explicit.
