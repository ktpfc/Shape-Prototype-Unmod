// Google Apps Script for the Shape unmoderated test. It receives one row per participant action from the
// prototype (src/research.ts) and adds it to the "Responses" tab. Setup steps are in the README.
const TAB = "Responses";
const HEADERS = ["Time", "Participant", "Task", "Screen", "Event", "Detail", "Device", "Browser", "OS", "Window size"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const r = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(TAB) || ss.insertSheet(TAB);
    // Keep the headings up to date (new columns are only ever added at the end, so older rows still line up).
    const head = sheet.getRange(1, 1, 1, HEADERS.length);
    if (sheet.getLastRow() === 0 || head.getValues()[0].join("|") !== HEADERS.join("|")) { head.setValues([HEADERS]).setFontWeight("bold"); sheet.setFrozenRows(1); }
    // Task is written as text ("2.1"), so Sheets doesn't treat it as a number.
    const cell = (v) => {
      const s = String(v == null ? "" : v).slice(0, 2000);
      return /^[=+\-@]/.test(s) ? "'" + s : s; // never run anything typed in as a formula
    };
    sheet.appendRow([new Date(r.time), cell(r.participant), "'" + cell(r.task), cell(r.screen), cell(r.event), cell(r.detail), cell(r.device), cell(r.browser), cell(r.os), cell(r.window)]);
    return ContentService.createTextOutput("ok");
  } finally {
    lock.releaseLock();
  }
}
