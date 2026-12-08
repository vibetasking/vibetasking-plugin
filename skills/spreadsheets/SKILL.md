---
name: spreadsheets
description: Create, read, edit and check Excel workbooks and Google Sheets spreadsheets.
  Covers the working action shapes of the Excel and Google Sheets toolkits, how to
  write ranges without corrupting phone numbers and dates, bulk edits with openpyxl
  and pandas, formula recalculation, messy data, layout and comparisons, and how to
  verify every write. Read it before building or changing a spreadsheet.
---

# Spreadsheets (ExcelOfficeToolkit, GoogleSheetsComposioToolkit)

## Commands

### Excel

```bash
list_toolkit_tools(name="excel")                                # list all actions
get_toolkit_tool(name="excel", tool="excel_create_excel_workbook")          # show parameters for an action
call_toolkit_tool(name="excel", tool="excel_create_excel_workbook", integration_id="<integration_id>", args={"filepath": "report.xlsx"})
call_toolkit_tool(name="excel", tool="excel_write_data_to_excel", integration_id="<integration_id>", args={"filepath": "report.xlsx", "sheet_name": "Sheet1", "data": [["Name", "Qty"], ["Ada", 3]], "start_cell": "A1"})
```

- `call_toolkit_tool(name="excel", tool="excel_create_excel_workbook", integration_id="<integration_id>", args={})` also creates Sheet1. Never call `call_toolkit_tool(name="excel", tool="excel_create_excel_worksheet", integration_id="<integration_id>", args={})` unless you need an additional one.
- Always set `include_ranges=True` when calling `call_toolkit_tool(name="excel", tool="excel_get_workbook_metadata", integration_id="<integration_id>", args={})`.
- Always provide `start_cell` when calling `call_toolkit_tool(name="excel", tool="excel_write_data_to_excel", integration_id="<integration_id>", args={})`.
- Always call `call_toolkit_tool(name="excel", tool="excel_validate_all_formulas", integration_id="<integration_id>", args={})` after writing data. It checks formula syntax and references only. It does not compute values or catch runtime errors like `#DIV/0!`. See "Formula recalculation" below.
- `call_toolkit_tool(name="excel", tool="excel_read_data_from_excel", integration_id="<integration_id>", args={})` returns formula cells as formula strings, not computed values.
- `excel` writes save in place on the target file, and every call loads and re-saves the whole workbook. Copy the user's original before editing it unless the task explicitly asks for an in-place edit, and batch bulk changes into one Python script rather than many CLI calls on a large file.
- Use English function names, commas as separators, periods for decimals, regardless of language.
- Prefer formulas that also work in Google Sheets. Keep formulas simple.

### Google Sheets

```bash
call_toolkit_tool(name="google_sheets", tool="googlesheets_get_sheet_names", integration_id="<integration_id>", args={"spreadsheet_id": "abc123"})
call_toolkit_tool(name="google_sheets", tool="googlesheets_values_get", integration_id="<integration_id>", args={"spreadsheet_id": "abc123", "range": "Sales!A1:D10"})
call_toolkit_tool(name="google_sheets", tool="googlesheets_values_update", integration_id="<integration_id>", args={"spreadsheet_id": "abc123", "range": "Sales!A2:D2", "values": [["Alice", 3, true, "a@y.com"]], "value_input_option": "RAW"})
call_toolkit_tool(name="google_sheets", tool="googlesheets_spreadsheets_values_append", integration_id="<integration_id>", args={"spreadsheet_id": "abc123", "range": "Sales", "values": [["Bob", 5, false, "b@y.com"]], "value_input_option": "RAW"})
```

These shapes are complete: call them as written. Over the MCP, `get_toolkit_tool`
with ``name`` `google_sheets` shows the parameters of any other action, and
`call_toolkit_tool` runs one.

- Creating a spreadsheet is `call_toolkit_tool(name="google_sheets", tool="googlesheets_create_google_sheet1", integration_id="<integration_id>", args={"title": "Sales"})`, not `create_spreadsheet` with `spreadsheet_name` (that action doesn't exist).
- `spreadsheets_values_append` appends after the last row of the table it detects in `range`. Give it a sheet-qualified range or the exact sheet name alone, never a bare `A:F`, and read `updates.updatedRange` in the response to see where the rows actually landed. For strict placement use `values_update`.
- `update_values_batch` writes several ranges in one call, `data` holding one `{"range": ..., "values": [[...]]}` object per range: `call_toolkit_tool(name="google_sheets", tool="googlesheets_update_values_batch", integration_id="<integration_id>", args={"spreadsheet_id": "abc123", "value_input_option": "RAW", "data": [{"range": "Sales!A2:B2", "values": [["Alice", 3]]}]})`.
- `googlesheets_values_get` returns a dict keyed by A1 notation (e.g., `{"A32": "Hello World"}`). Does NOT return empty cells. Don't assume fewer rows/columns than actually exist.
- Writing a range is `values_update`, not `update_spreadsheet_values`. `googlesheets_values_update` takes a 2D array (matrix). First element maps to the first cell in the range. Watch for off-by-one errors.
- Always pass `value_input_option: RAW` on `spreadsheets_values_append` and `values_update`, unless a formula genuinely needs USER_ENTERED evaluation. USER_ENTERED tells Sheets to reparse the string as if a human typed it, which silently strips a leading `+` from phone numbers and rewrites date-shaped text into a raw date serial number. Treat any phone-like or date-like text field as RAW-only.
- Never assume the first sheet is "Sheet1". Always retrieve actual sheet names first.
- Avoid `googlesheets_get_spreadsheet_info` with `include_grid_data=true` on large spreadsheets (HTTP 413).

## Python scripts (openpyxl, pandas)

For bulk work on `.xlsx` files, a Python script in your shell beats many CLI calls. Known traps:

- With `load_workbook(..., read_only=True)`, never call `ws.cell(row, col)` in a loop. Each call re-parses the sheet from the top, so a full scan turns quadratic: minutes on a few thousand rows. Stream with `ws.iter_rows(values_only=True)` instead. The same scan takes seconds.
- When a script times out, the script is usually the problem. Find and fix the slow part before rerunning with a longer `timeout`.
- Never save a workbook loaded with `data_only=True`. Saving replaces every formula with its cached value, permanently. Load with `data_only=True` only to read.
- A pandas round-trip (`read_excel` → `to_excel`) silently drops formulas, formatting, merged cells, and all other sheets. Use pandas when the deliverable is plain data. Edit existing workbooks with openpyxl.
- Write results to a new file and keep the user's original intact, unless the task explicitly says to modify it in place.

## Formula recalculation

Neither `excel` actions nor openpyxl compute formula values. They store formula strings, so many viewers show 0 or blank, and reads return the formula text. After writing formulas, recalculate headlessly and deliver the recalculated copy:

```bash
libreoffice --headless --convert-to xlsx --outdir recalculated file.xlsx
```

- Verify computed values by reading the recalculated copy with openpyxl `data_only=True`. Remember `call_toolkit_tool(name="excel", tool="excel_read_data_from_excel", integration_id="<integration_id>", args={})` returns formula strings, so it cannot do this.
- Scan the recalculated values for `#DIV/0!`, `#REF!`, `#VALUE!`, `#N/A`, and `#NAME?`. Deliver with zero formula errors.

Inside a run, `python system/skills/spreadsheets/rules/scripts/recalc.py file.xlsx` does both in one step: it recalculates the file in place and answers JSON with `total_errors` and the cells holding each error type. Trust `total_errors` over the cell list, which stops at a hundred per type. Before building a financial model, or choosing formulas the recalculation must evaluate (LibreOffice cannot evaluate `XLOOKUP`, `FILTER` or the other spilling functions), read `system/skills/spreadsheets/rules/xlsx.md`. Its `scripts/` paths are relative to `system/skills/spreadsheets/rules/`.

## Messy data

- Common issues include shifted dates, slightly mistyped identifiers, and flipped signs in numeric values.
- Watch out for suspicious high-level patterns that conflict with the user's task or perceived expectations.
- When you detect an issue, first try to work around it or correct it yourself. If that's not possible, clearly explain the problem to the user.

## Layout, formatting, and comparisons

When the user has not specified formatting rules, proactively make outputs easy to understand and review.

- In sheets where the columns have not been specified by the user, include extra columns with formulas to help validate the data.
- Use formatting to tell things apart, in tools that support it.

When comparing documents or sheets, be especially mindful of messy data.

- It's likely an item in one document maps to multiple items in the other.

When each row needs its own written reasoning or justification, write those texts yourself with your file writing tool, `excel_write_data_to_excel` or `googlesheets_values_update`. Text a script assembles from formulas or templates repeats itself and misses what is particular to each row. Use the shell for the number crunching, and write long runs of text in batches.

## Data verification

- After every write, read the range back and check it against its row and column context, since a value in the wrong cell reads as correct in isolation. Confirm you wrote to the intended cell ranges.
- When the read shows a mistake, roll back what was written by accident, then apply what is missing.
- When a mistake cannot be repaired, stop and tell the user what happened.
