---
id: reactive-resume
title: Resume Data & PDF Rendering
description: How ApplyOps manages resume data and generates tailored PDFs using local renderers.
sidebar_position: 4
---

## What it is

ApplyOps uses **Resume Studio** as its built-in resume editor. Resume data is stored locally inside ApplyOps, and PDFs are generated using local renderers (LaTeX via `tectonic` or Typst).

## Why it exists

Most users need a repeatable resume pipeline:

- one canonical structured resume source
- controlled project inclusion rules
- per-job tailored output without manual copy/paste

Resume Studio provides all of this without requiring any external service.

## How to get started

### Import your resume

1. Open **Resume Studio** in the left navigation.
2. Click **Import** and upload a PDF, DOCX, or JSON file.
3. ApplyOps extracts your resume data and creates a local Resume Studio document.

### Configure project behavior

In **Settings → Resume**:

1. Set `Max projects`.
2. Mark projects as **Must Include** where needed.
3. Mark remaining projects as **AI selectable**.
4. Save settings.

## Core concepts

### Project catalog

ApplyOps reads projects from `sections.projects.items` in the local Resume Studio document.

Each project is identified by:

- `id`
- `name`
- `description`
- `date`
- `visible` (visible in base resume)

### Project selection controls

The Settings UI supports 3 controls:

- **Must Include**: always include these projects.
- **AI Selectable**: pool of projects AI can pick from.
- **Max Projects**: final cap for included projects.

At generation time:

1. Must-include projects are added first.
2. AI picks up to remaining slots from AI-selectable projects.
3. Final visible projects are applied to the generated resume.

## Runtime behavior

### During PDF generation

High-level flow:

1. Load the local Resume Studio document.
2. Apply tailored summary/headline/skills.
3. Compute final visible projects from your selection rules.
4. Optionally rewrite outbound links to tracer links (per-job toggle).
5. Normalize the tailored resume data into ApplyOps' renderer document model.
6. Render the PDF with the configured renderer:
   - Local LaTeX with `tectonic`
   - Local Typst with `typst`

### Per-job tracer links

Before generating a PDF, each job can enable/disable tracer links.

- Disabled: original links remain unchanged.
- Enabled: eligible outbound links are rewritten to `https://<your-host>/cv/<company>-xx` (readable slug + 2-letter suffix).

For background pipeline generation, configure:

- `APPLYOPS_PUBLIC_BASE_URL=https://your-host`

Important:

- tracer enablement is gated by readiness checks
- if public host verification fails, enable is blocked until host health is restored
- toggle changes apply on next PDF generation only

### What ApplyOps changes with AI

Current AI-driven edits are intentionally scoped:

- `summary`
- `headline/title`
- `skills` and keywords
- project **visibility** (enable/disable per project)

### PDF renderer options

ApplyOps can generate the final PDF in 2 ways:

- `latex`: render locally with the Jake Gutierrez-based LaTeX template
- `typst`: render locally with Typst and the selected Typst theme

Notes:

- Resume Studio supplies the structured base resume and project data.
- In Docker deployments, `tectonic` and `typst` are bundled into the image for local rendering.
- In non-Docker local environments, install `tectonic` and optionally set `TECTONIC_BIN` if needed when using the LaTeX option.
- In non-Docker local environments, install `typst` and optionally set `TYPST_BIN` if needed when using the Typst option.

### Typst themes

Typst themes are defined as folders under `orchestrator/src/server/services/resume-renderer/typst-themes`.

Each theme folder contains:

- `theme.json`: id, label, description, renderer kind, entrypoint, and native theme tokens
- `main.typ`: the Typst template used by the native renderer

After adding or changing a theme, run:

```bash
npm run typst-theme:generate
npm run typst-theme:validate
```

The generated shared metadata powers the settings dropdowns, so theme PRs do not need hand-written UI enum changes.

For package-backed themes, set `kind` to `adapted` and read the normalized resume document with `json(__RESUME_DATA_PATH__)` from the Typst entrypoint.

## Common problems

- Resume Studio is empty:
  Open **Resume Studio** and import a PDF, DOCX, or JSON file.
- PDF generation fails:
  Ensure `tectonic` or `typst` is installed and accessible. Check `TECTONIC_BIN` / `TYPST_BIN` if the binary is not on your `PATH`.
- Project lists look stale:
  Re-import your resume if you changed the source and want those changes reflected in ApplyOps.

## Related pages

- [Resume Studio](./design-resume)
- [Settings](./settings)
- [Tracer Links](./tracer-links)

## API reference

```bash
# Get effective settings (includes resolved resumeProjects)
curl "http://localhost:3001/api/settings"
```

```bash
# Save project controls
curl -X PATCH "http://localhost:3001/api/settings" \
  -H "content-type: application/json" \
  -d '{
    "resumeProjects": {
      "maxProjects": 4,
      "lockedProjectIds": ["proj_a"],
      "aiSelectableProjectIds": ["proj_b","proj_c","proj_d"]
    }
  }'
```

```bash
# Regenerate PDF for a job after changing settings or resume data
curl -X POST "http://localhost:3001/api/jobs/<jobId>/generate-pdf"
```

## Troubleshooting and FAQ

### PDF generation fails because the renderer is unavailable

- Ensure `tectonic` is installed on the machine running ApplyOps.
- If the binary is installed outside your normal shell `PATH`, set `TECTONIC_BIN` to the executable path.
- Ensure `typst` is installed when using the Typst renderer.
- If the Typst binary is installed outside your normal shell `PATH`, set `TYPST_BIN` to the executable path.
- Re-run PDF generation after fixing the local renderer dependency.

## Best practices

- Keep base resume projects complete and up to date in Resume Studio.
- Use **Must Include** sparingly for cornerstone projects.
- Keep AI-selectable pool broad enough for job-specific relevance.
- After major resume edits, regenerate PDFs for active high-priority jobs.

### Add "context projects" even if they are usually hidden

The LLM only knows what exists in your resume data.

That means there is real value in adding additional projects, even if you keep them hidden by default:

- They increase the AI's context about your skills and range.
- They can be toggled on only when relevant to a role.

Example:

- If your main background is not Android, but you have one credible Android side project, include it in Resume Studio, but keep it hidden by default.
- For a mobile role, the AI can enable that project automatically based on the job description.

## Related pages

- [Settings](./settings)
- [Orchestrator](./orchestrator)
- [Ghostwriter](./ghostwriter)
- [Self-Hosting](../getting-started/self-hosting)
