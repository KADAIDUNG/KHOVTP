/**
 * Google Apps Script — Đồng bộ vị trí kệ 3D Kho VTP giữa mọi máy tính & điện thoại
 *
 * HƯỚNG DẪN CÀI ĐẶT (chỉ làm 1 lần, mất ~1 phút):
 * 1. Mở file Google Sheets Kho VTP -> chọn menu: Tiện ích mở rộng -> Apps Script.
 * 2. Xóa code mẫu cũ, dán toàn bộ nội dung file này vào rồi bấm Lưu (Ctrl + S).
 * 3. Bấm nút "Triển khai" (Deploy) -> "Tạo bản triển khai mới" (New deployment).
 * 4. Chọn loại: "Ứng dụng web" (Web app):
 *    - Thực thi dưới tư cách: Tôi (Me)
 *    - Người có quyền truy cập: Bất kỳ ai (Anyone)
 * 5. Bấm "Triển khai", cấp quyền (nếu hỏi) và copy đường link dạng:
 *    https://script.google.com/macros/s/.../exec
 * 6. Dán link đó vào dòng CLOUD_SYNC_URL ở đầu file warehouse3d.js (rồi đẩy lên GitHub Pages).
 */

const SHEET_NAME = "ViTri3D";

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange("A1").setValue('{"items":{},"groups":{},"removed":{}}');
    sheet.getRange("B1").setValue("Cập nhật lần cuối");
  }
  return sheet;
}

function doGet(e) {
  const sheet = getOrCreateSheet();
  const raw = String(sheet.getRange("A1").getValue() || '{"items":{},"groups":{},"removed":{}}');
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
    const sheet = getOrCreateSheet();
    sheet.getRange("A1").setValue(JSON.stringify(parsed));
    sheet.getRange("B1").setValue(new Date());
    return ContentService
      .createTextOutput(JSON.stringify({ status: "ok" }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: "error", message: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
