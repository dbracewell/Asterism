# EPIC-128: Merge duplicated backend helpers

Status: complete pending confirmation (US-128.1 done). Source: [backend cleanup audit](../reviews/2026-11-28-backend-cleanup-audit.md)
(2026-11-28), section 3.

## Objective

Give each repeated backend helper a single implementation in `common/`, so the
copies can't drift apart. Shared modules stay domain-neutral (CLAUDE.md §6.9).

## Stories

### US-128.1: One implementation per helper

- [x] Enum values: `settings/models._enum_values` and the inline lambda in
      `chatgpt/models.py` use `common/enums.enum_values`. Column definitions
      are unchanged, and `alembic check` shows no difference.
- [x] Directory size: `status/service._directory_size` uses
      `common/file_utils.calculate_directory_size`. Keep the behavior the
      status page needs (symlinks, unreadable files) and test it. (The shared
      version walks with `os.walk` and one `lstat` per file, and skips
      symlinks, so the status page no longer counts a link's own few bytes.)
- [x] JSON object from model output: one `common` helper replaces the
      `find("{")`/`rfind("}")` + `json.loads` copies in
      `chat/verification.py`, `study/drafting.py`,
      `prompt_templates/coach.py` and `reflections/draft.py`. Each caller keeps
      its own error handling, and tests cover a fenced reply, prose around the
      object and no object at all.
- [x] File name sanitizing: `data_export/archive.safe_name` and
      `canvas/exports.file_stem` share one helper. Existing export and download
      names don't change, or the release notes say how they changed.
- [x] Lint, typecheck and tests pass.
