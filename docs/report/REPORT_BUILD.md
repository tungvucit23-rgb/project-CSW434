# Build and edit the Đi Chung academic report

Run `build-report.bat` from this directory. Requirements: Python 3 with ReportLab, Pillow and PyMuPDF; MiKTeX XeLaTeX with geometry, fontspec, graphicx and hyperref (and their dependencies). The build runs XeLaTeX three times to resolve the automatic contents and figure/table references, then validates and packages the PDF.

The primary editable document is `main.tex` with `chapters/report.tex`. Edit the cover in main.tex and chapter prose in chapters/report.tex. The build preserves those edits. `generate_report.py` is the original editable content/diagram generator; running it explicitly overwrites main.tex and chapters/report.tex, so retain manual edits before regenerating. Diagram JSON and PDF files are in assets/diagrams; adjust the generator's graph definitions to regenerate them. Screenshots are actual, unretouched Android captures under assets/screenshots.

Final files are written to ../../artifacts/report. The source ZIP contains this complete working directory except output and Python caches. DOCX is not generated; the editable LaTeX source preserves the reference layout more reliably.

## Submission fields

The user confirmed Vũ Đức Tùng — 2331200132 and Lê Triết Huân — 2331200030. Lecturer name and official submission date remain explicitly marked on the cover. Replace both before submitting. The official course requirements PDF confirms Advanced Mobile Programming but contains no course code; CSW434 follows the user's assignment and repository name and needs institutional confirmation.

## Reference style and assets

The reference SportHub PDF has 31 A4 pages (595.276 × 841.890 pt), Latin Modern Roman 12 pt body, approximately 25.4 mm side margins, bold chapter/section hierarchy, centred bottom page numbers and 3×2 screenshot grids. All 31 pages were text-extracted and rendered for inspection. The new report uses XeLaTeX, Latin Modern, A4 and 25.4 mm margins, Roman front matter and Arabic main text. It adds the requested official university logo; the old cover did not contain one.

Logo source: https://eiu.edu.vn/wp-content/uploads/2026/01/cropped-EIU-LOGO-1-1.png, linked from the official https://eiu.edu.vn/ homepage, retrieved 7 December 2026. The logo is used solely to identify the academic institution. Diagram sources are original code-based representations of the inspected project. Technical references were checked against official documentation. No previous team's names, lecturer information or screenshots are reused.

## Evidence boundary

The 8 December DEMO_RICH update supersedes the earlier acceptance below: three actual LDPlayer devices, two native AI features, independently labelled alternative sources, rich private group feedback, and actual reset/export/import checks. Read `artifacts/demo-rich/acceptance.json` for current counts, timing and sources. The report now enforces 20–30 pages and includes 24 selected native views; 18 were refreshed from the rich dataset. Historical views retain their provenance. `scripts/demo-rich/update-report.py` updates the established source from measured acceptance and preserves the original report under the rich backup directory. Run it before this directory's normal build; do not regenerate all chapter prose with the original generator.

Source baseline: release/final-sprint, fdcfc4557b6b07e854e13cb4c4561295f5ab988d. Primary evidence: docs/demo/DEMO_TEST_REPORT.md, artifacts/demo test logs, the Screen rendering switch, repository implementations, API route files, configuration and lockfile. Historical QA documents remain supplementary; superseded failures are distinguished from the latest demo evidence. The final AI sprint changes are recorded separately from that baseline; main.tex and chapter text include their 7 December evidence.

The source has 41 route names mapped to 29 top-level screen component families. Neither number means that every button on 41 independent native screens was tested. Shared modes and recommendation/personal-editor subviews are separately labelled in the screenshot manifest. Local emulator, one LDPlayer plus a browser, real Gemini Discovery and Planner, validated RULE_BASED fallback and in-app notifications are verified. Three original Android captures were replaced by AI sprint captures, with APK digest and phase in capture_manifest.json; other images remain historical baseline captures. Cloud, five-device Presenter, FCM and Performance Console measurements are not claimed.

The group re-selection loading issue found during baseline capture was fixed in the final AI APK and the 87 mobile tests passed. AI acceptance deliberately created a separate group, generated real schedules and approved the Gemini proposal from LDPlayer and browser. See ../qa/REAL_AI_ACCEPTANCE.md for live-request results and failure boundaries. Lecturer and submission date still require confirmation.
