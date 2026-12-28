# Agent skills

Skills add instructions to an agent turn. The runtime loads the bundled `SKILL.md` directory and shortcut skill JSON files, then adds the selected skill prompt to the agent system prompt. The sidebar exposes built-in shortcut skills and lets the user select a skill before sending a message.

## Skill formats

- **Skill library:** one folder per skill containing `SKILL.md`. The runtime reads the simple `name` and `description` frontmatter fields and uses the remaining Markdown as prompt text.
- **LORD shortcuts:** JSON files in the skills directory with `id`, `name`, `description`, and `prompt` fields.
- **Workspace custom skills:** the agent-runtime helpers can load skills from `.lord/skills/`; the main web request path currently resolves its shared `SkillsRegistry` from the bundled skills directory.

The extension package also contains plugin manifest/lifecycle helpers. Their presence does not mean every marketplace lifecycle is surfaced in the current IDE UI.

## Use a skill

In the agent sidebar, open **Skills**, choose a skill, and send the resulting prompt. The `lord agent skill <name>` CLI wrapper sends a slash-prefixed prompt through `ClawAgent`; it does not use the IDE runtime’s workspace tool loop.

## Add a JSON shortcut skill

```json
{
  "id": "my-skill",
  "name": "My Skill",
  "description": "A short description.",
  "prompt": "Instructions to include in the agent turn.",
  "tags": ["custom"]
}
```

Use the format and directory expected by `SkillsRegistry`. Avoid placing credentials in skill prompts. A skill is prompt content, not an isolated permission policy.
