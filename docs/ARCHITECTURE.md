# Architecture

## Principles
1. **Local-first.** All data lives in the browser (IndexedDB). No account, no server, works offline.
2. **Privacy.** Bank statements are parsed on-device and never uploaded.
3. **Fully customisable.** Categories, groups, accounts, pay cycle, currency and budgets are data, not code.
4. **Pure domain logic.** `src/domain` has no UI/DB imports, so it is easy to unit test (it replaces the Excel formulas).
5. **Feature folders.** Each screen owns its components, hooks and tests under `src/features/<name>`.

## Layers
```
UI (features/, components/)  →  hooks/  →  domain/ (pure calculations)
                                   ↓
                               db/ (IndexedDB repositories)
```

## Folder guide
| Path                    | Purpose |
|-------------------------|---------|
| `public/`               | Static assets, PWA icons, `robots`/favicon |
| `src/app/`              | App shell: router, providers, layout, service-worker registration |
| `src/db/`               | IndexedDB schema, migrations, repositories, export/import of backups |
| `src/domain/`           | Pure logic: cycles, budget maths, balances, statistics, debt payoff, savings progress, categorisation rules |
| `src/features/`         | One folder per screen/feature (see mapping doc) |
| `src/features/import/parsers/` | One parser per format: CSV (with column mapping), OFX/QIF, XLSX (this workbook) |
| `src/components/`       | Shared UI: budget rows, balance bar. `charts/` holds dependency-free SVG charts (columns, stacked, line, ranked bars) using the validated colour palette |
| `src/hooks/`            | Shared React hooks |
| `src/lib/`              | Generic helpers (dates, money formatting, ids) |
| `src/styles/`           | Global styles, design tokens, themes |
| `src/types/`            | Shared TypeScript types |
| `tests/unit/`           | Unit tests (mirrors `src/`) |
| `tests/fixtures/`       | Anonymised sample statements for parser tests |
| `scripts/`              | Dev/maintenance scripts (e.g. convert the original `.xlsx` into a seed JSON) |
| `samples/`              | Your private statements (git-ignored) |
| `docs/`                 | Design docs |

## Data model (draft)
- `Account { id, name, openingBalance }`
- `Group { id, name, kind: income|expense|debt|savings, order }`
- `Category { id, name, groupId, notes, monthlyBudget, budgets? }`. `monthlyBudget` is the amount for any period before the first dated change (and for every period on a category that never changed). `budgets` is an optional map of period key (`YYYY-MM`) to the amount that applies from that period until the next entry, resolved by `domain/budget/budgets.ts`. It is a plain optional field, so adding it needed no database schema change and existing data is read exactly as before.
- `Transaction { id, date, accountId, categoryId, description, moneyIn, moneyOut, importId? }`
- `Debt { id, name, balance, interestRate, categoryId }`
- `SavingsPot { id, name, balance, target, categoryId }`
- `PayCycleSettings { dayOfMonth, weekendRule, holidays[] }`
- `Settings { currency, locale, theme, bonuses? }`. `bonuses` is an optional list of `BonusPlan { id, name, amount, period, parts[] }` (each part: label, amount, optional categoryId, done). It lives on the settings row as a plain optional field, so it needed no database schema change; `domain/budget/bonus.ts` holds the sums and `updateBonuses` in `db/repo.ts` makes each edit a single read-change-write so quick edits never overwrite each other. A transaction can carry an optional `bonusId` (a plain optional field: no schema change, existing transactions are untouched). `useLedger` exposes two views: `txs` (everything: balances and the Activity list, because the money really moved) and `salaryTxs` (everything without bonus-tagged transactions: the budget, Home, Stats and the forecast read this). `periodFlow` leaves bonus flows out of the month's money in/out but keeps them in the closing balance. A tag that points at a plan that no longer exists is ignored, so nothing is ever hidden, and deleting a plan clears its tags after confirmation. `domain/budget/bonus.ts` also holds `bonusSpending` (received, spent, left, per category).
- **Carried-over money** follows the same pattern as the bonus tag, with no schema change: `Transaction.carry?: boolean` marks a payment made from money left over from before the period, and `Settings.carryOvers?: Record<'YYYY-MM', cents>` holds an amount typed in for a period (optional; absent means automatic). `domain/budget/carry.ts` works out the automatic amount (spending accounts' balance the day before the period starts, less bonus money still in them, never below zero) and `carryState` (amount, used, left). `isOffBudget` (= bonus-tagged or `carry`) is what `salaryOnly`, the balance bar's month flow and the Stats "include" switch use, so carry-tagged payments move the balance but stay out of the budget, Stats and forecast. `hooks/useCarry.ts` feeds the `CarryRow` shown in the income section.
- **Logged order and reordering**: `Transaction.seq?` (optional rising number from `lib/id.nextSeq`) orders rows on the same date (`domain/transactions/order.ts`); the drag handle in Activity rewrites the day's numbers.
- **Quick add**: `features/transactions/TransactionEditor.tsx` is the one add/edit form (used by Activity and by the floating `QuickAdd` button). Suggestions (`domain/transactions/suggest.ts`), the duplicate check (`duplicates.ts`) and rule-based category guesses (`categorise.ts`) are pure functions.
- **Backups**: `Settings.lastBackup?` (ISO time) drives the reminder (`domain/backup/due.ts`); `features/settings/backup.ts` saves via the share sheet when available, else downloads.
- **Drill-down**: a category is passed to Activity in the address (`#transactions?category=<id|none>`), read by `Transactions`; `App` ignores the query when choosing the screen.

## Statement import flow
`file → detect format (CSV | PDF) → parse → map columns (saved per layout) → auto-categorise (rules from past descriptions) → review screen → de-duplicate → save`

PDFs: pdf.js extracts text with positions (lazy-loaded); `parsers/pdfTable.ts` (pure, tested) rebuilds the table from the header row's column positions, appends wrapped description lines, infers missing years, and works out money in/out from the running balance when amounts are unsigned. The result is the same shape as a parsed CSV, so one mapping/review UI serves both.

## Forecast
`domain/forecast/recurring.ts` finds payments that repeat (same category, similar amount, once per period, in at least two earlier periods; wording is only used for uncategorised items) and pairs up transfers between your own accounts. `domain/forecast/forecast.ts` (pure, tested) starts from the last logged day, subtracts bills not yet seen (overdue ones start switched off), adds expected pay, and works out the rest of the spending per category from two guides: **habits** (this period's pace, only with three or more purchases, blended by the share of the period elapsed with what the category usually costs per period) and **budget** (what is left after what is spent and any bill still due in the category, including unpaid debt and savings budgets; "buffer" categories are never assumed spent). The basis is chosen by the person: `cautious` (the higher of the two per category, the default), `budget` or `habits`; the end balance under each is always returned. A category with fewer than three purchases and no repeat history is a one-off and adds nothing. `features/forecast` is the screen; `components/charts/ForecastChart.tsx` draws it.

## Excel import (any workbook)
`.xlsx → scan.ts (find tables by structure) → classify.ts (group repeated tables, score each table's role from headings + cell types, auto-map columns) → person reviews/overrides → workbook.ts buildPlan (pure) → applyWorkbook.ts (one Dexie transaction; merge or fresh)`.

- **No sheet names or fixed positions.** A table is a header row of short text labels with data beneath it. Side-by-side tables, blank-row gaps inside a ledger, note cells in a header row and `TOTAL` rows are handled.
- **Roles:** transactions, budget, categories, accounts, savings goals, debts, pay periods, public holidays, or ignore. Lookalikes (a dashboard summary of the same data) are ranked by how many useful columns they have, and the extras are switched off with a note.
- **Same headings on several sheets = one source** (one tab per month).
- **Fees** are added to money out. A **balance column** is trusted only where it adds up, and then gives each account's opening balance; otherwise the accounts table's balance is used, and a mismatch is reported.
- **Manual override** is the guarantee: any table can be set to any role and its columns chosen.
- Re-importing is idempotent: names match accounts/categories/debts/goals; transactions by fingerprint.

## Roadmap
1. **Foundation** – scaffold, PWA shell, DB, settings (categories/accounts/pay cycle)
2. **Core** – transactions, budget, dashboard, month picker
3. **Import** – CSV with column mapping, then OFX/XLSX, categorisation rules, de-dup
4. **Tracking** – debt, savings, weekly review, history charts
5. **Polish** – onboarding, templates for other users, backup/export, theming, i18n
