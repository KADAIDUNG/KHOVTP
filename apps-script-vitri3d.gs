/**
 * Google Apps Script — Đồng bộ vị trí kệ 3D Kho VTP vào Sheet5 (gid=1187856519)
 *
 * CÁCH CẬP NHẬT (chỉ làm 1 lần, giữ nguyên link Web App cũ):
 * 1. Mở Google Sheets Kho VTP -> Tiện ích mở rộng -> Apps Script.
 * 2. Xóa code cũ, dán toàn bộ code này vào rồi bấm Lưu (Ctrl + S).
 * 3. Bấm "Triển khai" (Deploy) -> "Quản lý các bản triển khai" (Manage deployments).
 * 4. Bấm biểu tượng cây bút (Chỉnh sửa) -> mục Phiên bản chọn "Phiên bản mới" -> bấm "Triển khai".
 *    (Giữ nguyên link Web App cũ, không cần sửa gì thêm trên web!)
 */

const SPREADSHEET_ID = "1MZc2w_GY5RS0oMwVcBcfo9NN1l0m54j7q57GlGacKAw";
const TARGET_SHEET_ID = 1187856519; // Sheet5 (gid=1187856519)
const FALLBACK_SHEET_NAME = "Sheet5";

const TABLE_HEADERS = [
  "Khu vực / Kệ",
  "Kệ số (Ô)",
  "Tầng",
  "Mã vật tư",
  "Tên vật tư",
  "Lô",
  "Số lượng",
  "ĐVT",
  "Nhóm vật tư"
];

function getTargetSheet() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === TARGET_SHEET_ID) {
      return sheets[i];
    }
  }
  let sheet = ss.getSheetByName(FALLBACK_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(FALLBACK_SHEET_NAME);
  }
  return sheet;
}

function ensureSheetHeader(sheet) {
  const headerRange = sheet.getRange(1, 1, 1, TABLE_HEADERS.length);
  const current = headerRange.getValues()[0];
  if (String(current[0] || "").trim() !== TABLE_HEADERS[0]) {
    headerRange.setValues([TABLE_HEADERS]);
    headerRange.setFontWeight("bold");
    headerRange.setBackground("#991b1b");
    headerRange.setFontColor("#ffffff");
  }
  if (!sheet.getRange("K1").getValue()) {
    sheet.getRange("K1").setValue("Cập nhật lần cuối");
    sheet.getRange("K1").setFontWeight("bold");
  }
  if (!sheet.getRange("L1").getValue()) {
    sheet.getRange("L1").setValue("SYNC_JSON (Không xóa)");
    sheet.getRange("L1").setFontWeight("bold");
  }
}

function doGet(e) {
  const sheet = getTargetSheet();
  let raw = String(sheet.getRange("L2").getValue() || "").trim();
  if (!raw || raw[0] !== "{") {
    // Tương thích ngược nếu trước đó lưu JSON ở A1
    const a1 = String(sheet.getRange("A1").getValue() || "").trim();
    raw = a1 && a1[0] === "{" ? a1 : '{"items":{},"groups":{},"removed":{}}';
  }
  const cb = e && e.parameter && e.parameter.callback;
  if (cb) {
    return ContentService
      .createTextOutput(cb + "(" + raw + ");")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(raw)
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const body = e && e.postData && e.postData.contents ? e.postData.contents : "";
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Dữ liệu không hợp lệ");
    }

    const sheet = getTargetSheet();
    ensureSheetHeader(sheet);

    // 1. Lưu JSON đồng bộ gọn nhẹ vào ô L2 (để mọi máy tính & điện thoại tải lại chính xác)
    const syncState = {
      items: parsed.items && typeof parsed.items === "object" ? parsed.items : {},
      groups: parsed.groups && typeof parsed.groups === "object" ? parsed.groups : {},
      removed: parsed.removed && typeof parsed.removed === "object" ? parsed.removed : {}
    };
    sheet.getRange("K2").setValue(new Date());
    sheet.getRange("L2").setValue(JSON.stringify(syncState));

    // 2. Ghi bảng danh sách vật tư theo vị trí kệ (cột A:I) để dễ xem trực tiếp trên Google Sheets
    const rows = Array.isArray(parsed.rows) ? parsed.rows : [];
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, TABLE_HEADERS.length).clearContent();
    }
    if (rows.length > 0) {
      const normalizedRows = rows.map(function (r) {
        const arr = Array.isArray(r) ? r.slice(0, TABLE_HEADERS.length) : [];
        while (arr.length < TABLE_HEADERS.length) arr.push("");
        return arr;
      });
      sheet.getRange(2, 1, normalizedRows.length, TABLE_HEADERS.length).setValues(normalizedRows);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: "ok", savedRows: rows.length, sheet: sheet.getName() }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: "error", message: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
