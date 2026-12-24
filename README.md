# Forms

Visual form and survey system built for DooTask (v0.3.0).

## Highlights

- **Templates & Workbench**: Filter forms by status and keyword, create from scratch or start from a modal of 4 built-in templates (Team Event Registration, Customer Satisfaction Survey, Feature & Bug Intake, Anonymous Suggestion Box), duplicate, publish, pause, archive, or restore with native confirmation dialogs.
- **18 Field Types, Multi-Page Stepping & Visual Designer**: Short text, long text, single choice & multiple choice (with "Other (please specify)" and **per-option quotas**), dropdown (with quotas), number, star rating (1–5 / 1–10), date, date & time, email, phone, website URL, image upload, file attachment, handwritten signature, consent checkbox, display-only section headers, and **page breaks (`page_break`)** with conditional **page jump rules**, empty-page skipping, per-page validation, and history-stack back navigation — plus conditional visibility logic and desktop/mobile live preview.
- **Flexible Distribution & Receipt Codes**: Internal (named or anonymous), public no-login share links (`/apps/forms/f/<shareToken>`), and pre-gated password protection, with quotas, deadlines, one-response-per-user/browser limits, client-side QR codes, and unique **submission receipt codes** (`FM-YYYYMMDD-XXXX`).
- **Submission Automation & Instant Notifications**: One-click subscription toggle with automatic「Forms」bot Markdown notifications (`.open-micro-app` deep-link button to open exact response detail), menu unread badge, **auto-push to DooTask group chats**, and **auto-create DooTask project tasks** with variable templates (`{{field:...}}`).
- **Responses, Excel/CSV Export & Analytics**: Searchable table/cards, detail drawer with image preview, 60s signed attachment download, native `addTask` pre-fill modal, **native Excel (`.xlsx`) & CSV export** via 60s signed links, 7/14-day trend charts, per-question analytics, OpenAPI (`doo app call`), and AI Assistant knowledge base.
