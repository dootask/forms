# 0.3.0

- Added **Page Break (`page_break`)** field type (18 field types total) for multi-page stepped form filling with optional conditional **page jump rules** (jump to a target page or directly to submit), automatic empty-page skipping when all fields on a page are conditionally hidden, per-page validation, and history-stack Back navigation. Forms without page breaks remain 100% unchanged in single-page mode.
- Added **native Excel (`.xlsx`) export** generated on the backend via dynamically loaded SheetJS with auto-computed column widths (`!cols`) and clean UTF-8 formatting, delivered through 60-second short-lived signed download links + `@dootask/tools` `download(url)` for seamless compatibility across desktop web, Electron, and mobile App WebViews.
- Preserved full backward compatibility with `0.1.0` and `0.2.0` SQLite data volumes.
