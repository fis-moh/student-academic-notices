# Counselor Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Turn the single-notice page into a hub of student-counselor parent letters, each issuable for one student or a batch, one A4 page per student.

**Architecture:** Stay in the single `index.html`. A `REPORTS` registry describes each letter (fields + Arabic text templates). One shared renderer builds a `.doc-page` (existing header, logo, frame, signatures) per student into `#print-root`; the existing fit-to-page logic runs per page. A home screen lists report cards; the form is generated from the report's field list; single/batch toggle.

**Tech Stack:** Plain HTML/JS, Tailwind CDN, Tajawal. Verification: Node 22 + Playwright 1.63 (`/opt/npm-tools`), `pdfinfo`.

**Spec:** `docs/superpowers/specs/2026-12-14-counselor-reports-design.md`

## Global Constraints

- Single file `index.html`; no build step, no new runtime dependency; Vercel static deploy unchanged.
- RTL Arabic, Tajawal, Tailwind CDN as today; logo SVG not duplicated.
- Each student = exactly one A4 page (`210mm × 295mm`), content never overflows; page break after every page except the last.
- Signatures fixed: `الموجه الطلابي` / `أ. هزان العثمان`, `مدير المدرسة` / `أ. زيد آل داود`.
- Letter wording: formal, no regulation article numbers or named procedures. Existing delay notice text stays word-for-word.
- User-entered text is inserted with `textContent` or `esc()`, never raw into innerHTML.
- Nothing is pushed to GitHub before the owner reviews the result.

## Review Focus

- A name or free text containing `<`, `&`, quotes renders literally (no markup injection).
- Very long free text (violation description, 10 subjects, 31 absence dates) still fits one page by shrinking font.
- Batch list with blank lines, duplicate names, Arabic-Indic digits, or a pasted Excel column (`\n`, `\r\n`, tabs) yields clean rows; blank rows are ignored.
- Batch with zero valid students or single mode without a name shows a message and does not open print.
- Switching report type clears the previous form's values; switching single↔batch keeps shared fields.

---

### Task 1: Registry + shared renderer, delay notice unchanged

**Files:**
- Modify: `index.html`
- Create: `tests/render.test.mjs`, `tests/helpers.mjs`

**Interfaces:**
- Produces (in `index.html`, global scope):
  - `REPORTS: Report[]` where `Report = { id, group, title, docTitle, fields: Field[], body(v): string[], table?(v): {head: string[], rows: string[][]}, closing(v): string }`; `Field = { id, label, type: 'text'|'select'|'textarea'|'subjects', options?: string[], placeholder?, default?, perStudent?: boolean }`; body/closing return HTML strings built with `hl()`/`esc()`.
  - `esc(s: string): string`, `hl(s: string): string` (wraps escaped `s` in `<span class="hl">`).
  - `buildPage(report: Report, v: Record<string,string>, student: {name: string, cls: string, detail: string}): HTMLElement` returns a `.doc-page`.
  - `fitPage(page: HTMLElement): void`.
  - `renderAll(report, v, students): void` fills `#print-root` with pages and fits each.
- `tests/helpers.mjs` exports `openPage(): Promise<{page, browser}>` (loads `file://.../index.html`, blocks external requests) and `pdfPages(page): Promise<number>` (prints PDF with `preferCSSPageSize`, returns `pdfinfo` page count).

- [ ] **Step 1: Write failing test** `tests/render.test.mjs` with `test('delay notice renders one page with name and subjects')`: call `renderAll(REPORTS.find(r=>r.id==='academic-delay'), {academicYear:'1448 هـ', semester:'الأول', period:'الفترة الأولى', subjects:'الرياضيات\nالفيزياء', date:'1 رجب 1448 هـ'}, [{name:'محمد عبدالله', cls:'', detail:''}])`; assert `#print-root .doc-page` count is 1, text contains `محمد عبدالله`, `تأخر دراسي`, `الرياضيات`, `أ. هزان العثمان`; and `test('escapes markup in name')` with name `<img src=x onerror=1>&` asserting no `img` element inside the page and the literal text present.
- [ ] **Step 2: Run** `node --test tests/` — Expected: FAIL (`renderAll` not defined).
- [ ] **Step 3: Implement** the registry, `esc`, `hl`, `buildPage`, `fitPage`, `renderAll` in `index.html`; convert `#printable-document` into a `.doc-page` template cloned per student inside `#print-root`; keep header/logo/frame CSS; move the delay notice wording into the `academic-delay` entry unchanged. Keep the old form working by calling `renderAll` from `printOrSavePDF`.
- [ ] **Step 4: Run** `node --test tests/` — Expected: PASS. Also `pdfPages` for the delay notice equals 1.
- [ ] **Step 5: Commit** `git add index.html tests && git commit -m "refactor: config-driven report renderer"`

### Task 2: Home screen, generated form, single mode

**Files:**
- Modify: `index.html`; Test: `tests/ui.test.mjs`

**Interfaces:**
- Consumes: `REPORTS`, `renderAll` from Task 1.
- Produces: `showHome(): void`, `openReport(id: string): void`, `collectValues(report): Record<string,string>`; DOM: `#home` (cards `[data-report-id]` grouped by `Report.group`), `#report-form` (inputs `#f-<field.id>`; shared fields `#f-studentName`, `#f-studentClass`, `#f-noticeDate`), `#mode-single`, `#mode-batch`, `#issue-btn`, `#message`.

- [ ] **Step 1: Write failing tests** `home lists a card for every REPORTS entry grouped by group`; `opening a report builds one input per field plus shared fields`; `issue without name shows message in #message and prints nothing` (stub `window.print` to count calls: 0); `issue with name calls print once and #print-root has 1 page`; `switching report clears previous values`.
- [ ] **Step 2: Run** `node --test tests/ui.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** `showHome`, `openReport`, `collectValues`, form generator from `Field[]` (`subjects` type reuses the current add/remove rows, max 10; `textarea` for free text), validation message (not `alert`), back-to-home button, hijri date default as today. Keep footer credit.
- [ ] **Step 4: Run** all tests — Expected: PASS.
- [ ] **Step 5: Commit** `feat: report hub and generated forms`

### Task 3: Batch mode

**Files:**
- Modify: `index.html`; Test: `tests/batch.test.mjs`

**Interfaces:**
- Consumes: `openReport`, `renderAll`, `collectValues`.
- Produces: `parseStudents(text: string): {name: string, cls: string, detail: string}[]` — one student per line, columns split by tab (Excel paste) or ` | `; trims, drops blank lines and exact duplicate rows, leaves digits as typed (Arabic-Indic or Latin); batch table `#batch-table` with add/remove row and a `#batch-paste` textarea feeding it.

- [ ] **Step 1: Write failing tests** `parseStudents('أحمد\tأول ثانوي/1\t3\r\n\r\nسالم\tأول ثانوي/2\t1\nأحمد\tأول ثانوي/1\t3')` equals two entries (`{name:'أحمد',cls:'أول ثانوي/1',detail:'3'}`, `{name:'سالم',cls:'أول ثانوي/2',detail:'1'}`); `batch of 3 yields 3 .doc-page and pdfPages === 3`; `batch with no valid rows shows message and does not print`; `per-student detail appears only on its own page`; `shared fields stay when toggling modes`.
- [ ] **Step 2: Run** `node --test tests/batch.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** `parseStudents`, the batch toggle/table/paste UI, and `renderAll` multi-page output with `page-break-after: always` on all but the last page. Detail column label comes from the report's field marked `perStudent: true`.
- [ ] **Step 4: Run** all tests — Expected: PASS.
- [ ] **Step 5: Commit** `feat: batch issuing`

### Task 4: Letters

**Files:**
- Modify: `index.html`; Test: `tests/letters.test.mjs`

**Interfaces:**
- Consumes: registry shape from Task 1.
- Produces `REPORTS` entries with these ids and fields (all share the common student/class/date fields):
  - `absence` — `excuse: select(بعذر|بدون عذر)`, `days: text perStudent`, `warning: select(بدون إنذار|الإنذار الأول|الإنذار الثاني|الإنذار الثالث)`
  - `tardiness` — `times: text perStudent`, `dates: textarea`, `warning: select(same)`; table of dates
  - `behavior` — `incident: textarea`, `incidentDate: text`, `action: textarea`
  - `summons` — `reason: textarea`, `visitDay: text`, `visitDate: text`, `visitTime: text`
  - `appreciation` — `reason: textarea`
  - `academic-delay` — unchanged from Task 1.
  Warning level changes the letter's closing paragraph (escalating firmness, never cites regulations).

- [ ] **Step 1: Write failing tests** per report: renders one page, contains the student name, the entered field values, the report's `docTitle`, and the signatures; `absence` with `excuse=بعذر` contains `بعذر` and omits `بدون عذر`; `warning` levels 1/2/3 produce three distinct closing paragraphs; each report with its longest realistic input (800-char `incident`, 31 dates) fits one page (`frame.scrollHeight <= frame.clientHeight + 1`) and `pdfPages === 1`.
- [ ] **Step 2: Run** `node --test tests/letters.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** the five new registry entries with formal Arabic wording in the tone of the existing notice (opening: partnership between home and school; address: `المكرم ولي أمر الطالب / … حفظه الله`; salutation as today).
- [ ] **Step 4: Run** all tests — Expected: PASS.
- [ ] **Step 5: Commit** `feat: counselor letters`

### Task 5: Visual check on iPhone/Android viewports and print

**Files:** Create: `tests/screens/` (git-ignored screenshots).

- [ ] **Step 1:** With Playwright at 390×844 and 412×915, screenshot home, a single form, batch form; render each report to PDF and rasterize with `pdftoppm -r 60`; look at every page for overflow, clipped text, wrong direction.
- [ ] **Step 2:** Fix any layout defect found; re-run `node --test tests/` — all PASS.
- [ ] **Step 3: Commit** `fix: layout polish` (only if changes) and report results to the owner for approval before any push.
