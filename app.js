"use strict";

/* =========================================================
   Kho VTP — Full 8-Page Dashboard (Style & Architecture: Kho Sơn)
   Data Source: Google Sheets (ZMM07 + MB51 via gviz/tq JSONP)
   ========================================================= */
const SHEET_ID = "1MZc2w_GY5RS0oMwVcBcfo9NN1l0m54j7q57GlGacKAw";
const SHEET_GID = "1647974832";

const expectedLabels = [
  "Nhà máy (Plant)", "Kho (Sloc)", "Tên kho (Sloc name)", "Phân loại (Material type)",
  "Phân nhóm (Material group)", "Mã vật tư (Material)", "Diễn giải (Material description)",
  "Lô (Batch)", "HSQĐ (Conversion rate)", "Số lượng tồn (UU) (Unrestricted used sto",
  "Số lượng tồn (Block) (Blocked stock)", "Đơn vị tính chính (Base unit)",
  "Tồn quy đổi theo HSQĐ (Qty in Alt unit)", "Đơn vị tính quy đổi (Alt unit)",
  "Tồn kho đặc biệt (Special stock)", "Tên dự án (Project name)", "Khách hàng (Customer)",
  "KH nội bộ (Internal customer)", "Tổng tồn (total stock)", "Tên NCC (Vendor name)"
];

const movementHeaders = [
  "Phân nhóm (Material group)", "Material", "Material Description", "Batch",
  "Storage Location", "Movement Type", "Movement Type Text", "Debit/Credit Ind.",
  "Material Document", "Posting Date", "Quantity", "Base Unit of Measure", "Deleted", "Reversal"
];

const PAGES = {
  overview: ["TỔNG QUAN", "Bàn điều hành kho VTP", "Một góc nhìn rõ ràng cho toàn bộ vật tư, tồn kho và nhập xuất."],
  stock: ["TỒN KHO", "Vật tư hiện có", "Phân tích tồn kho ZMM07 theo phân nhóm, kho Sloc và từng đơn vị tính."],
  movements: ["NHẬP – XUẤT", "Dòng chảy vật tư MB51", "Theo dõi xu hướng nhập – xuất theo tháng chứng từ và loại nghiệp vụ."],
  projects: ["DỰ ÁN & NCC", "Tồn kho theo Dự án & Đối tác", "Phân bổ tồn kho ZMM07 theo Tên dự án, Nhà cung cấp và Khách hàng."],
  compare: ["SO SÁNH KỲ", "Đối chiếu hai kỳ MB51", "So sánh lượng nhập – xuất giữa hai ngày, tháng, hai tháng hoặc quý."],
  details: ["DỮ LIỆU CHI TIẾT", "Tra cứu dữ liệu nguồn", "Xem trực tiếp bảng tồn kho ZMM07 và nhật ký giao dịch MB51."],
  daily: ["BÁO CÁO NGÀY", "Báo cáo ngày Kho VTP", "Tổng hợp phát sinh nhập – xuất trong ngày và tồn kho hiện tại."],
  warehouse3d: ["DIGITAL TWIN 3D", "Không gian kho VTP 3D", "Khám phá trực quan các phân khu kệ hàng VTP và Heatmap tồn kho trong không gian 3D."]
};

const state = {
  stock: [],
  movements: [],
  stockLoaded: false,
  movementsLoaded: false,
  loading: false,
  selectedStockGroup: "",
  selectedProjectKey: "",
  detailTab: "zmm07"
};

const charts = {};
const reportTables = new Map();
const REPORT_PAGE_SIZE = 20;

const byId = (id) => document.getElementById(id);
const numFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const pctFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const palette = ["#e26038", "#087f74", "#3978c5", "#899e72", "#7c65c1", "#d98231", "#b45d91", "#63828f"];

/* =========================================================
   Utilities
   ========================================================= */
function escapeHtml(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function numericValue(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value ?? "").trim();
  if (!/^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(text)) return null;
  const parsed = Number(text.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function fmtNum(v) {
  return v === null || v === undefined ? "—" : numFmt.format(v);
}

function cellValue(row, index) {
  const cell = row.c && row.c[index];
  return cell && cell.v != null ? cell.v : "";
}

function parseGvizDate(value) {
  const match = /^Date\((\d{4}),(\d{1,2}),(\d{1,2})\)$/.exec(String(value));
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]) + 1;
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function fmtDateVN(iso) {
  return iso ? iso.split("-").reverse().join("/") : "Chưa rõ";
}

function sumQuantity(rows, key) {
  let sum = 0;
  let hasKnown = false;
  for (const r of rows) {
    if (r[key] !== null && r[key] !== undefined) {
      sum += r[key];
      hasKnown = true;
    }
  }
  return hasKnown ? Number(sum.toFixed(4)) : 0;
}

function updateSelect(select, values, placeholder) {
  if (!select) return;
  const prev = select.value;
  select.replaceChildren(new Option(placeholder, ""));
  [...new Set(values.filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "vi"))
    .forEach((v) => select.add(new Option(v, v)));
  if ([...select.options].some((o) => o.value === prev)) select.value = prev;
}

function loadGvizJsonp(paramsObj, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const cb = "vtpCb_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    const script = document.createElement("script");
    let done = false;
    const timer = setTimeout(() => finish(new Error("Kết nối Google Sheets hết thời gian.")), timeoutMs);

    function finish(err, table) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      script.remove();
      delete window[cb];
      if (err) reject(err);
      else resolve(table);
    }

    window[cb] = (res) => {
      if (!res || res.status !== "ok") {
        const msg = res && res.errors && res.errors[0] && res.errors[0].detailed_message;
        finish(new Error(msg || "Google Sheets không trả về dữ liệu."));
      } else {
        finish(null, res.table);
      }
    };
    script.onerror = () => finish(new Error("Không kết nối được Google Sheets. Kiểm tra mạng và quyền chia sẻ."));
    const params = new URLSearchParams({ ...paramsObj, tqx: "responseHandler:" + cb });
    script.src = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?${params}`;
    document.head.appendChild(script);
  });
}

/* =========================================================
   Parsing ZMM07 & MB51
   ========================================================= */
function parseZmm07(table) {
  if (!table || !Array.isArray(table.cols) || !Array.isArray(table.rows) ||
      expectedLabels.some((label, i) => !table.cols[i] || table.cols[i].label !== label)) {
    throw new Error("Cấu trúc cột ZMM07 đã thay đổi. Vui lòng kiểm tra bảng nguồn.");
  }
  return table.rows.map((row, idx) => {
    const values = expectedLabels.map((_, i) => cellValue(row, i));
    return {
      _id: idx,
      values,
      plant: String(values[0]).trim(),
      warehouse: String(values[1]).trim(),
      warehouseName: String(values[2]).trim(),
      materialType: String(values[3]).trim(),
      group: String(values[4]).trim(),
      code: String(values[5]).trim(),
      name: String(values[6]).trim(),
      batch: String(values[7]).trim(),
      conversionRate: String(values[8]).trim(),
      available: numericValue(values[9]),
      blocked: numericValue(values[10]),
      unit: String(values[11]).trim(),
      altQty: numericValue(values[12]),
      altUnit: String(values[13]).trim(),
      specialStock: String(values[14]).trim(),
      project: String(values[15]).trim(),
      customer: String(values[16]).trim(),
      internalCustomer: String(values[17]).trim(),
      total: numericValue(values[18]),
      vendor: String(values[19]).trim()
    };
  }).filter((r) => r.code || r.name);
}

function parseMb51(table) {
  if (!table || !Array.isArray(table.cols) || !Array.isArray(table.rows) ||
      movementHeaders.some((label, i) => !table.cols[i] || table.cols[i].label !== label)) {
    throw new Error("Cấu trúc cột MB51 đã thay đổi. Vui lòng kiểm tra bảng nguồn.");
  }
  return table.rows.map((row, idx) => {
    const values = movementHeaders.map((_, i) => cellValue(row, i));
    const date = parseGvizDate(values[9]);
    values[9] = date || String(values[9]);
    return {
      _id: idx,
      values,
      group: String(values[0]).trim(),
      code: String(values[1]).trim(),
      name: String(values[2]).trim(),
      batch: String(values[3]).trim(),
      warehouse: String(values[4]).trim(),
      type: String(values[5]).trim(),
      typeText: String(values[6]).trim(),
      debitCredit: String(values[7]).trim(),
      document: String(values[8]).trim(),
      date,
      quantity: numericValue(values[10]),
      unit: String(values[11]).trim(),
      deleted: String(values[12]).trim(),
      reversal: String(values[13]).trim()
    };
  }).filter((r) => r.code || r.name || r.document);
}

/* =========================================================
   Paginated Report Table Engine (Same as Kho Sơn)
   ========================================================= */
function renderReportPage(id) {
  const report = reportTables.get(id);
  const body = byId(`${id}Body`);
  const pagination = document.querySelector(`[data-pagination="${id}"]`);
  if (!report || !body || !pagination) return;

  const pages = Math.max(1, Math.ceil(report.rows.length / REPORT_PAGE_SIZE));
  report.page = Math.min(Math.max(report.page, 0), pages - 1);
  body.replaceChildren();

  const frag = document.createDocumentFragment();
  const slice = report.rows.slice(report.page * REPORT_PAGE_SIZE, (report.page + 1) * REPORT_PAGE_SIZE);

  for (const item of slice) {
    const cells = Array.isArray(item) ? item : item.cells;
    const details = !Array.isArray(item) && Array.isArray(item.details) ? item.details : null;
    const row = document.createElement("tr");
    if (!Array.isArray(item) && item.className) row.className = item.className;
    if (!Array.isArray(item) && item.onClick) {
      row.classList.add("row-clickable");
      row.addEventListener("click", item.onClick);
    }

    for (const val of cells) {
      const td = document.createElement("td");
      td.textContent = String(val);
      row.appendChild(td);
    }
    frag.appendChild(row);

    if (details && details.length) {
      row.classList.add("row-expandable");
      row.title = "Bấm để xem / ẩn chi tiết các lượt phát sinh";
      const subRows = details.map((subCells) => {
        const subTr = document.createElement("tr");
        subTr.className = "row-sub-detail";
        subTr.hidden = true;
        for (const v of subCells) {
          const td = document.createElement("td");
          td.textContent = String(v);
          subTr.appendChild(td);
        }
        frag.appendChild(subTr);
        return subTr;
      });
      row.addEventListener("click", () => {
        const open = !row.classList.contains("is-expanded");
        row.classList.toggle("is-expanded", open);
        const firstTd = row.firstElementChild;
        if (firstTd) firstTd.textContent = firstTd.textContent.replace(/^[▸▾]/, open ? "▾" : "▸");
        subRows.forEach((tr) => { tr.hidden = !open; });
      });
    }
  }

  if (!report.rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = body.closest("table").querySelectorAll("th").length;
    td.className = "report-empty";
    td.textContent = "Không có dữ liệu phù hợp với bộ lọc hiện tại.";
    tr.appendChild(td);
    frag.appendChild(tr);
  }

  body.appendChild(frag);
  const countEl = byId(`${id}Count`);
  if (countEl) countEl.textContent = `${numFmt.format(report.rows.length)} dòng`;
  pagination.querySelector("span").textContent = `Trang ${report.page + 1} / ${pages}`;
  pagination.querySelector('[data-direction="-1"]').disabled = report.page === 0;
  pagination.querySelector('[data-direction="1"]').disabled = report.page >= pages - 1;
}

function setReportRows(id, rows) {
  reportTables.set(id, { rows, page: 0 });
  renderReportPage(id);
}

/* =========================================================
   Shared Filtering
   ========================================================= */
function getFilteredStock() {
  const wh = byId("warehouseFilter").value;
  const grp = byId("groupFilter").value;
  const plant = byId("plantFilter").value;
  const status = byId("stockStatusFilter").value;
  const q = byId("searchFilter").value.trim().toLocaleLowerCase("vi");

  return state.stock.filter((r) => {
    if (wh && r.warehouse !== wh) return false;
    if (grp && r.group !== grp) return false;
    if (plant && r.plant !== plant) return false;
    if (status === "positive" && !(r.total !== null && r.total > 0)) return false;
    if (status === "blocked" && !(r.blocked !== null && r.blocked > 0)) return false;
    if (status === "nonpositive" && !(r.total !== null && r.total <= 0)) return false;
    if (status === "unknown" && r.total !== null) return false;
    if (q) {
      const hit = [r.code, r.name, r.batch, r.warehouse, r.warehouseName, r.group, r.project, r.vendor, r.customer, r.plant]
        .some((v) => v.toLocaleLowerCase("vi").includes(q));
      if (!hit) return false;
    }
    return true;
  });
}

function getFilteredMovements(ignoreDates = false) {
  const from = ignoreDates ? "" : byId("fromDate").value;
  const to = ignoreDates ? "" : byId("toDate").value;
  const wh = byId("warehouseFilter").value;
  const grp = byId("groupFilter").value;
  const q = byId("searchFilter").value.trim().toLocaleLowerCase("vi");
  const hideFlagged = byId("hideFlaggedMovements") && byId("hideFlaggedMovements").checked;

  return state.movements.filter((r) => {
    if (wh && r.warehouse !== wh) return false;
    if (grp && r.group !== grp) return false;
    if (hideFlagged && (r.deleted || r.reversal)) return false;
    if (from && (!r.date || r.date < from)) return false;
    if (to && (!r.date || r.date > to)) return false;
    if (q) {
      const hit = [r.code, r.name, r.batch, r.document, r.group, r.warehouse, r.type, r.typeText]
        .some((v) => v.toLocaleLowerCase("vi").includes(q));
      if (!hit) return false;
    }
    return true;
  });
}

/* =========================================================
   ECharts Setup & Resize
   ========================================================= */
function createCharts() {
  if (typeof echarts === "undefined") return;
  const ids = [
    "chartStockGroupBar", "chartStockWarehousePie", "chartTopMaterials",
    "chartInboundTrend", "chartMovementTypes", "chartTopMoveMaterials",
    "chartProjects", "chartCompareFlow", "chartCompareGroups"
  ];
  ids.forEach((id) => {
    const el = byId(id);
    if (el) charts[id] = echarts.init(el);
  });

  if (charts.chartStockGroupBar) {
    charts.chartStockGroupBar.on("click", (params) => {
      if (params && params.name) selectStockGroup(params.name);
    });
  }
  if (charts.chartProjects) {
    charts.chartProjects.on("click", (params) => {
      if (params && params.name) {
        state.selectedProjectKey = params.name;
        renderProjectsPage(getFilteredStock());
      }
    });
  }
  window.addEventListener("resize", resizeVisibleCharts);
}

function resizeVisibleCharts() {
  Object.values(charts).forEach((ch) => {
    if (ch && ch.getDom().offsetParent !== null) ch.resize();
  });
}

/* =========================================================
   01 / OVERVIEW PAGE
   ========================================================= */
function renderUnitBreakdownHtml(rows, key) {
  const map = new Map();
  rows.forEach((r) => {
    if (r[key] === null) return;
    const u = r.unit || "Khác";
    map.set(u, (map.get(u) || 0) + r[key]);
  });
  const top = [...map.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3);
  if (!top.length) return "—";
  return top.map(([u, v]) => `<span class="kpi-unit-row"><strong>${numFmt.format(v)}</strong><em>${escapeHtml(u)}</em></span>`).join("");
}

function renderOverview(stockRows, moveRows) {
  byId("kpiStock").innerHTML = renderUnitBreakdownHtml(stockRows, "total");
  byId("kpiAvailable").innerHTML = renderUnitBreakdownHtml(stockRows, "available");

  const blockedRows = stockRows.filter((r) => r.blocked !== null && r.blocked > 0);
  const nonPosRows = stockRows.filter((r) => r.total !== null && r.total <= 0);
  byId("kpiBlocked").textContent = numFmt.format(blockedRows.length);
  byId("kpiBlockedNote").textContent = blockedRows.length ? "Dòng đang có tồn khóa" : "Không có dòng bị khóa";
  byId("kpiBlockedSplit").innerHTML = `
    <div class="kpi-move-stat is-out"><strong>${numFmt.format(nonPosRows.length)}</strong><span>Tồn ≤ 0</span></div>
    <div class="kpi-move-stat is-son"><strong>${numFmt.format(new Set(blockedRows.map((r) => r.code)).size)}</strong><span>Mã Block</span></div>
  `;

  const inMoves = moveRows.filter((r) => r.quantity !== null && r.quantity > 0).length;
  const outMoves = moveRows.filter((r) => r.quantity !== null && r.quantity < 0).length;
  byId("kpiMove").textContent = numFmt.format(moveRows.length);
  byId("kpiMoveSplit").innerHTML = `
    <div class="kpi-move-stat is-in"><strong>${numFmt.format(inMoves)}</strong><span>Nhập</span></div>
    <div class="kpi-move-stat is-out"><strong>${numFmt.format(outMoves)}</strong><span>Xuất</span></div>
  `;

  const uniqueCodes = new Set(stockRows.map((r) => r.code).filter(Boolean)).size;
  const uniqueWh = new Set(stockRows.map((r) => r.warehouse).filter(Boolean)).size;
  const uniqueGroups = new Set(stockRows.map((r) => r.group).filter(Boolean)).size;
  byId("kpiMaterial").textContent = numFmt.format(uniqueCodes);
  byId("kpiMaterialSplit").innerHTML = `
    <div class="kpi-move-stat is-vlh"><strong>${numFmt.format(uniqueWh)}</strong><span>Kho Sloc</span></div>
    <div class="kpi-move-stat is-khi"><strong>${numFmt.format(uniqueGroups)}</strong><span>Phân nhóm</span></div>
  `;

  const projects = new Set(stockRows.map((r) => r.project).filter(Boolean)).size;
  const vendors = new Set(stockRows.map((r) => r.vendor).filter(Boolean)).size;
  byId("kpiProject").textContent = numFmt.format(projects);
  byId("kpiProjectSplit").innerHTML = `
    <div class="kpi-move-stat is-in"><strong>${numFmt.format(vendors)}</strong><span>Nhà CC</span></div>
    <div class="kpi-move-stat is-son"><strong>${numFmt.format(stockRows.length)}</strong><span>Dòng ZMM07</span></div>
  `;

  // Overview summary table (Group x Unit)
  const summaryMap = new Map();
  stockRows.forEach((r) => {
    const g = r.group || "Chưa phân nhóm";
    const u = r.unit || "—";
    const k = `${g}|||${u}`;
    if (!summaryMap.has(k)) {
      summaryMap.set(k, { group: g, unit: u, codes: new Set(), uu: 0, blk: 0, total: 0 });
    }
    const entry = summaryMap.get(k);
    if (r.code) entry.codes.add(r.code);
    entry.uu += r.available || 0;
    entry.blk += r.blocked || 0;
    entry.total += r.total || 0;
  });

  const rows = [...summaryMap.values()]
    .sort((a, b) => b.total - a.total || a.group.localeCompare(b.group, "vi"))
    .map((x) => ({
      cells: [x.group, numFmt.format(x.codes.size), numFmt.format(x.uu), numFmt.format(x.blk), numFmt.format(x.total), x.unit],
      className: x.blk > 0 ? "row-blocked" : "",
      onClick: () => {
        byId("groupFilter").value = x.group === "Chưa phân nhóm" ? "" : x.group;
        renderAll();
        location.hash = "stock";
      }
    }));
  setReportRows("overviewStock", rows);
}

/* =========================================================
   02 / STOCK PAGE
   ========================================================= */
function selectStockGroup(groupName) {
  state.selectedStockGroup = groupName || "";
  byId("stockGroupSelect").value = state.selectedStockGroup;
  renderStockGroupDetails(getFilteredStock());
}

function groupStockByCodeAndBatch(rows) {
  const map = new Map();
  for (const r of rows) {
    const key = `${r.code}|||${r.batch}|||${r.unit}`;
    if (!map.has(key)) {
      map.set(key, {
        _id: r._id,
        code: r.code,
        name: r.name,
        batch: r.batch,
        unit: r.unit,
        group: r.group,
        warehouses: new Set(),
        total: 0,
        hasTotal: false,
        blocked: 0
      });
    }
    const item = map.get(key);
    if (!item.name && r.name) item.name = r.name;
    if (!item.group && r.group) item.group = r.group;
    const whLabel = r.warehouse ? (r.warehouseName ? `${r.warehouse} · ${r.warehouseName}` : r.warehouse) : "";
    if (whLabel) item.warehouses.add(whLabel);
    if (r.total !== null) {
      item.total = Number((item.total + r.total).toFixed(4));
      item.hasTotal = true;
    }
    if (r.blocked !== null) {
      item.blocked = Number((item.blocked + r.blocked).toFixed(4));
    }
  }
  return [...map.values()].map((item) => ({
    ...item,
    warehouseDisplay: [...item.warehouses].join(", ") || "—",
    totalValue: item.hasTotal ? item.total : null
  }));
}

function renderStockGroupDetails(stockRows) {
  const panel = byId("stockDetails");
  if (!state.selectedStockGroup) {
    panel.hidden = true;
    return;
  }
  const matched = groupStockByCodeAndBatch(
    stockRows.filter((r) => (r.group || "Chưa phân nhóm") === state.selectedStockGroup)
  );
  panel.hidden = false;
  byId("stockDetailsTitle").textContent = `${state.selectedStockGroup} (${numFmt.format(matched.length)} dòng đã gộp)`;
  const tbody = byId("stockDetailsBody");
  tbody.innerHTML = matched.slice(0, 150).map((r) => `
    <tr class="row-clickable" data-open-stock="${r._id}">
      <td>${escapeHtml(r.code || "—")}</td>
      <td>${escapeHtml(r.name || "—")}</td>
      <td>${escapeHtml(r.warehouseDisplay)}</td>
      <td>${escapeHtml(r.batch || "—")}</td>
      <td><strong>${fmtNum(r.totalValue)}</strong></td>
      <td>${escapeHtml(r.unit || "—")}</td>
    </tr>
  `).join("");
  byId("stockDetailsEmpty").hidden = matched.length > 0;
}

function renderStockPage(stockRows) {
  const unit = byId("unitFilter").value;
  const unitRows = unit ? stockRows.filter((r) => r.unit === unit) : stockRows;
  byId("stockBarKicker").textContent = unit
    ? `Đơn vị tính: ${unit} · bấm thanh cột để xem chi tiết từng mã trong phân nhóm`
    : "Chọn 1 đơn vị tính ở bộ lọc chung để so sánh chính xác";

  // 1. Bar chart by Material Group
  const grpMap = new Map();
  unitRows.forEach((r) => {
    const g = r.group || "Chưa phân nhóm";
    grpMap.set(g, (grpMap.get(g) || 0) + (r.total || 0));
  });
  const grpArr = [...grpMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  if (charts.chartStockGroupBar) {
    charts.chartStockGroupBar.setOption({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 10, right: 20, top: 20, bottom: 55, containLabel: true },
      xAxis: {
        type: "category",
        data: grpArr.map(([k]) => k),
        axisLabel: { rotate: 22, color: "#54665b", fontSize: 10, width: 110, overflow: "truncate" }
      },
      yAxis: { type: "value", axisLabel: { color: "#68776a", fontSize: 10 } },
      series: [{
        name: `Tổng tồn (${unit || "—"})`,
        type: "bar",
        barMaxWidth: 38,
        data: grpArr.map(([, v], idx) => ({
          value: Number(v.toFixed(2)),
          itemStyle: { color: v < 0 ? "#d65545" : palette[idx % palette.length], borderRadius: [7, 7, 0, 0] }
        }))
      }]
    }, true);
  }

  // 2. Donut chart by Warehouse (Sloc)
  const whMap = new Map();
  unitRows.forEach((r) => {
    const label = r.warehouse ? (r.warehouseName ? `${r.warehouse} · ${r.warehouseName}` : r.warehouse) : "Chưa rõ kho";
    whMap.set(label, (whMap.get(label) || 0) + Math.max(0, r.total || 0));
  });
  const whArr = [...whMap.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (charts.chartStockWarehousePie) {
    charts.chartStockWarehousePie.setOption({
      tooltip: { trigger: "item", formatter: "{b}: <b>{c}</b> ({d}%)" },
      legend: { bottom: 0, textStyle: { fontSize: 10, color: "#54665b" } },
      color: palette,
      series: [{
        type: "pie",
        radius: ["45%", "72%"],
        center: ["50%", "44%"],
        itemStyle: { borderRadius: 6, borderColor: "#f8f8f2", borderWidth: 2 },
        label: { show: false },
        data: whArr.map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      }]
    }, true);
  }

  // 3. Top 10 Materials (UU vs Block)
  const matMap = new Map();
  unitRows.forEach((r) => {
    const key = r.code || r.name;
    if (!matMap.has(key)) matMap.set(key, { name: `${r.code} · ${r.name}`.slice(0, 32), uu: 0, blk: 0, total: 0 });
    const entry = matMap.get(key);
    entry.uu += r.available || 0;
    entry.blk += r.blocked || 0;
    entry.total += r.total || 0;
  });
  const topMat = [...matMap.values()].sort((a, b) => b.total - a.total).slice(0, 10).reverse();
  if (charts.chartTopMaterials) {
    charts.chartTopMaterials.setOption({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { fontSize: 10 } },
      grid: { left: 10, right: 18, top: 12, bottom: 32, containLabel: true },
      xAxis: { type: "value", axisLabel: { fontSize: 10 } },
      yAxis: { type: "category", data: topMat.map((m) => m.name), axisLabel: { fontSize: 10, width: 145, overflow: "truncate" } },
      series: [
        { name: "Khả dụng (UU)", type: "bar", stack: "s", data: topMat.map((m) => Number(m.uu.toFixed(2))), itemStyle: { color: "#087f74" } },
        { name: "Tồn Block", type: "bar", stack: "s", data: topMat.map((m) => Number(m.blk.toFixed(2))), itemStyle: { color: "#e26038", borderRadius: [0, 5, 5, 0] } }
      ]
    }, true);
  }

  // Group dropdown for inline details
  updateSelect(byId("stockGroupSelect"), stockRows.map((r) => r.group || "Chưa phân nhóm"), "Chọn phân nhóm vật tư");
  renderStockGroupDetails(stockRows);

  // Paginated stock report table (merged by Material Code + Batch + Unit)
  const mergedStock = groupStockByCodeAndBatch(stockRows);
  const tableRows = mergedStock.map((r) => ({
    cells: [
      r.group || "—",
      r.warehouseDisplay,
      r.code || "—",
      r.name || "—",
      r.batch || "—",
      fmtNum(r.totalValue),
      r.unit || "—"
    ],
    className: r.totalValue !== null && r.totalValue < 0 ? "row-negative" : (r.blocked > 0 ? "row-blocked" : ""),
    onClick: () => openMaterialDrawer(r._id)
  }));
  setReportRows("stockReport", tableRows);
}

/* =========================================================
   03 / MOVEMENTS (MB51) PAGE
   ========================================================= */
function populateMovementTrendControls(moveRows) {
  updateSelect(byId("trendGroup"), moveRows.map((r) => r.group), "Tất cả phân nhóm");
  const unitSel = byId("trendUnit");
  const prev = unitSel.value;
  const units = [...new Set(moveRows.map((r) => r.unit).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  unitSel.replaceChildren();
  if (!units.length) {
    unitSel.add(new Option("Không có dữ liệu", ""));
  } else {
    units.forEach((u) => unitSel.add(new Option(u, u)));
    unitSel.value = units.includes(prev) ? prev : (units.includes("CAI") ? "CAI" : units[0]);
  }
}

function renderMovementsPage(moveRows) {
  populateMovementTrendControls(moveRows);
  const tGroup = byId("trendGroup").value;
  const tUnit = byId("trendUnit").value;

  const scoped = moveRows.filter((r) => (!tGroup || r.group === tGroup) && (!tUnit || r.unit === tUnit));
  byId("trendUnitNote").textContent = tUnit
    ? `Đang hiển thị ${numFmt.format(scoped.length)} giao dịch MB51 với đơn vị tính ${tUnit}.`
    : "Chưa có dữ liệu MB51 khớp bộ lọc.";

  // Monthly In / Out / Net
  const monthMap = new Map();
  scoped.forEach((r) => {
    if (!r.date || r.quantity === null) return;
    const m = r.date.slice(0, 7);
    if (!monthMap.has(m)) monthMap.set(m, { inQty: 0, outQty: 0 });
    const entry = monthMap.get(m);
    if (r.quantity > 0) entry.inQty += r.quantity;
    else if (r.quantity < 0) entry.outQty += Math.abs(r.quantity);
  });
  const months = [...monthMap.keys()].sort().slice(-15);

  if (charts.chartInboundTrend) {
    charts.chartInboundTrend.setOption({
      tooltip: { trigger: "axis" },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 12, right: 16, top: 20, bottom: 38, containLabel: true },
      xAxis: { type: "category", data: months.map((m) => `${m.slice(5)}/${m.slice(0, 4)}`) },
      yAxis: { type: "value" },
      series: [
        { name: "Nhập", type: "bar", data: months.map((m) => Number(monthMap.get(m).inQty.toFixed(2))), itemStyle: { color: "#087f74", borderRadius: [5, 5, 0, 0] } },
        { name: "Xuất", type: "bar", data: months.map((m) => Number(monthMap.get(m).outQty.toFixed(2))), itemStyle: { color: "#e26038", borderRadius: [5, 5, 0, 0] } },
        { name: "Biến động ròng", type: "line", smooth: true, data: months.map((m) => Number((monthMap.get(m).inQty - monthMap.get(m).outQty).toFixed(2))), itemStyle: { color: "#7c65c1" } }
      ]
    }, true);
  }

  // Movement Types Chart
  const typeMap = new Map();
  scoped.forEach((r) => {
    const label = `${r.type || "—"} · ${r.typeText || "Khác"}`;
    typeMap.set(label, (typeMap.get(label) || 0) + 1);
  });
  const topTypes = [...typeMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).reverse();
  if (charts.chartMovementTypes) {
    charts.chartMovementTypes.setOption({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 10, right: 20, top: 12, bottom: 16, containLabel: true },
      xAxis: { type: "value" },
      yAxis: { type: "category", data: topTypes.map(([k]) => k), axisLabel: { width: 150, overflow: "truncate", fontSize: 10 } },
      series: [{ type: "bar", data: topTypes.map(([, v]) => v), itemStyle: { color: "#3978c5", borderRadius: [0, 6, 6, 0] } }]
    }, true);
  }

  // Top Moving Materials Chart
  const matMap = new Map();
  scoped.forEach((r) => {
    if (!r.code || r.quantity === null) return;
    if (!matMap.has(r.code)) matMap.set(r.code, { label: `${r.code} · ${r.name}`.slice(0, 32), vol: 0 });
    matMap.get(r.code).vol += Math.abs(r.quantity);
  });
  const topMats = [...matMap.values()].sort((a, b) => b.vol - a.vol).slice(0, 8).reverse();
  if (charts.chartTopMoveMaterials) {
    charts.chartTopMoveMaterials.setOption({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 10, right: 20, top: 12, bottom: 16, containLabel: true },
      xAxis: { type: "value" },
      yAxis: { type: "category", data: topMats.map((m) => m.label), axisLabel: { width: 150, overflow: "truncate", fontSize: 10 } },
      series: [{ type: "bar", data: topMats.map((m) => Number(m.vol.toFixed(2))), itemStyle: { color: "#d98231", borderRadius: [0, 6, 6, 0] } }]
    }, true);
  }

  // Monthly x Material Table
  const detailMap = new Map();
  scoped.forEach((r) => {
    if (!r.date || r.quantity === null) return;
    const m = r.date.slice(0, 7);
    const k = `${m}|||${r.code}`;
    if (!detailMap.has(k)) detailMap.set(k, { month: m, code: r.code, name: r.name, inQty: 0, outQty: 0, unit: r.unit });
    const entry = detailMap.get(k);
    if (r.quantity > 0) entry.inQty += r.quantity;
    else if (r.quantity < 0) entry.outQty += Math.abs(r.quantity);
  });
  const tableRows = [...detailMap.values()]
    .sort((a, b) => b.month.localeCompare(a.month) || (b.inQty + b.outQty) - (a.inQty + a.outQty))
    .map((x) => [
      `${x.month.slice(5)}/${x.month.slice(0, 4)}`,
      x.code || "—",
      x.name || "—",
      numFmt.format(x.inQty),
      numFmt.format(x.outQty),
      numFmt.format(x.inQty - x.outQty),
      x.unit || "—"
    ]);
  setReportRows("movementReport", tableRows);
}

/* =========================================================
   04 / PROJECTS & VENDORS PAGE
   ========================================================= */
function renderProjectsPage(stockRows) {
  const dim = byId("projectDimension").value;
  const dimLabels = { project: "Tên dự án", vendor: "Nhà cung cấp (NCC)", customer: "Khách hàng" };
  byId("projectChartTitle").textContent = `Tồn kho theo ${dimLabels[dim]}`;

  const unitSel = byId("projectUnit");
  const prevUnit = unitSel.value;
  const units = [...new Set(stockRows.map((r) => r.unit).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  unitSel.replaceChildren();
  units.forEach((u) => unitSel.add(new Option(u, u)));
  const unit = units.includes(prevUnit) ? prevUnit : (byId("unitFilter").value || units[0] || "");
  if (unit) unitSel.value = unit;

  const scoped = stockRows.filter((r) => (!unit || r.unit === unit) && r[dim]);
  const map = new Map();
  scoped.forEach((r) => {
    const key = r[dim];
    map.set(key, (map.get(key) || 0) + (r.total || 0));
  });
  const bars = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).reverse();

  byId("projectNote").textContent = scoped.length
    ? `Hiển thị top ${bars.length} ${dimLabels[dim].toLowerCase()} có tồn lớn nhất (${unit || "—"}). Bấm vào thanh để xem chi tiết.`
    : `Không có dữ liệu ${dimLabels[dim].toLowerCase()} cho bộ lọc hiện tại.`;

  if (charts.chartProjects) {
    charts.chartProjects.setOption({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 12, right: 24, top: 14, bottom: 20, containLabel: true },
      xAxis: { type: "value" },
      yAxis: { type: "category", data: bars.map(([k]) => k), axisLabel: { width: 190, overflow: "truncate", fontSize: 10.5 } },
      series: [{
        type: "bar",
        barMaxWidth: 26,
        data: bars.map(([, v]) => ({ value: Number(v.toFixed(2)), itemStyle: { color: "#e26038", borderRadius: [0, 6, 6, 0] } }))
      }]
    }, true);
  }

  // Inline details when a project/vendor is clicked
  const detailPanel = byId("projectDetails");
  const matched = state.selectedProjectKey ? scoped.filter((r) => r[dim] === state.selectedProjectKey) : [];
  detailPanel.hidden = !state.selectedProjectKey || !matched.length;
  if (!detailPanel.hidden) {
    byId("projectDetailsTitle").textContent = state.selectedProjectKey;
    byId("projectDetailsSummary").textContent = `${numFmt.format(matched.length)} dòng tồn · Tổng: ${numFmt.format(sumQuantity(matched, "total"))} ${unit}`;
    byId("projectDetailsBody").innerHTML = matched.slice(0, 150).map((r) => `
      <tr class="row-clickable" data-open-stock="${r._id}">
        <td>${escapeHtml(r.group || "—")}</td>
        <td>${escapeHtml(r.warehouse || "—")}</td>
        <td>${escapeHtml(r.code || "—")}</td>
        <td>${escapeHtml(r.name || "—")}</td>
        <td>${escapeHtml(r.batch || "—")}</td>
        <td><strong>${fmtNum(r.total)}</strong></td>
        <td>${escapeHtml(r.unit || "—")}</td>
      </tr>
    `).join("");
  }

  // Table with local search
  const localQ = byId("projectReportSearch").value.trim().toLocaleLowerCase("vi");
  const tableRows = stockRows
    .filter((r) => r.project || r.vendor || r.customer)
    .filter((r) => !localQ || [r.project, r.vendor, r.customer, r.code, r.name, r.warehouse].some((v) => v.toLocaleLowerCase("vi").includes(localQ)))
    .map((r) => ({
      cells: [
        r.project || "—",
        r.vendor || r.customer || "—",
        r.warehouse || "—",
        r.code || "—",
        r.name || "—",
        fmtNum(r.total),
        r.unit || "—"
      ],
      onClick: () => openMaterialDrawer(r._id)
    }));
  setReportRows("projectReport", tableRows);
}

/* =========================================================
   05 / COMPARE PERIODS (MB51) PAGE
   ========================================================= */
function initComparisonDefaults() {
  const dates = state.movements.map((r) => r.date).filter(Boolean).sort();
  if (!dates.length) return;
  const latest = dates[dates.length - 1];
  const latestMonth = latest.slice(0, 7);
  const [y, m] = latestMonth.split("-").map(Number);
  const prevDate = new Date(y, m - 2, 1);
  const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;

  if (!byId("compareDayB").value) byId("compareDayB").value = latest;
  if (!byId("compareDayA").value) byId("compareDayA").value = dates[Math.max(0, dates.length - 2)] || latest;
  if (!byId("compareMonthB1").value) byId("compareMonthB1").value = latestMonth;
  if (!byId("compareMonthA1").value) byId("compareMonthA1").value = prevMonth;
  if (!byId("compareMonthB2").value) byId("compareMonthB2").value = prevMonth;
  if (!byId("compareMonthA2").value) byId("compareMonthA2").value = prevMonth;
  if (!byId("compareYearB").value) byId("compareYearB").value = y;
  if (!byId("compareYearA").value) byId("compareYearA").value = y;
  byId("compareQuarterB").value = Math.ceil(m / 3);
  byId("compareQuarterA").value = Math.max(1, Math.ceil(m / 3) - 1);
}

function syncCompareModeFields() {
  const mode = byId("compareMode").value;
  document.querySelectorAll("[data-compare-mode]").forEach((el) => {
    const allowed = el.dataset.compareMode.split(" ");
    el.hidden = !allowed.includes(mode);
  });
}

function getPeriodMatcher(side) {
  const mode = byId("compareMode").value;
  if (mode === "day") {
    const d = byId(`compareDay${side}`).value;
    return { label: d ? fmtDateVN(d) : "Chưa chọn ngày", valid: Boolean(d), match: (r) => r.date === d };
  }
  if (mode === "month") {
    const m = byId(`compareMonth${side}1`).value;
    return { label: m ? `Tháng ${m.slice(5)}/${m.slice(0, 4)}` : "Chưa chọn tháng", valid: Boolean(m), match: (r) => r.date && r.date.startsWith(m) };
  }
  if (mode === "twoMonths") {
    const m1 = byId(`compareMonth${side}1`).value;
    const m2 = byId(`compareMonth${side}2`).value;
    return {
      label: m1 && m2 ? `${m1.slice(5)}/${m1.slice(0, 4)} & ${m2.slice(5)}/${m2.slice(0, 4)}` : "Chưa chọn đủ 2 tháng",
      valid: Boolean(m1 && m2),
      match: (r) => r.date && (r.date.startsWith(m1) || r.date.startsWith(m2))
    };
  }
  const y = Number(byId(`compareYear${side}`).value);
  const q = Number(byId(`compareQuarter${side}`).value);
  const startM = (q - 1) * 3 + 1;
  const endM = q * 3;
  return {
    label: y ? `Quý ${q}/${y}` : "Chưa chọn quý",
    valid: Boolean(y && q),
    match: (r) => {
      if (!r.date) return false;
      const ry = Number(r.date.slice(0, 4));
      const rm = Number(r.date.slice(5, 7));
      return ry === y && rm >= startM && rm <= endM;
    }
  };
}

function renderComparePage() {
  syncCompareModeFields();
  const baseRows = getFilteredMovements(true);

  updateSelect(byId("compareGroup"), baseRows.map((r) => r.group), "Tất cả phân nhóm");
  const grp = byId("compareGroup").value;
  const grpRows = grp ? baseRows.filter((r) => r.group === grp) : baseRows;
  updateSelect(byId("compareMaterial"), grpRows.map((r) => r.code), "Tất cả mã vật tư");
  const mat = byId("compareMaterial").value;
  const matRows = mat ? grpRows.filter((r) => r.code === mat) : grpRows;

  const unitSel = byId("compareUnit");
  const prevUnit = unitSel.value;
  const units = [...new Set(matRows.map((r) => r.unit).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  unitSel.replaceChildren();
  units.forEach((u) => unitSel.add(new Option(u, u)));
  const unit = units.includes(prevUnit) ? prevUnit : (units.includes("CAI") ? "CAI" : units[0] || "");
  if (unit) unitSel.value = unit;

  const pA = getPeriodMatcher("A");
  const pB = getPeriodMatcher("B");
  const errEl = byId("compareError");
  const resEl = byId("comparisonResults");

  if (!unit || !pA.valid || !pB.valid) {
    errEl.textContent = !unit ? "Không có dữ liệu MB51 để so sánh." : "Vui lòng chọn đầy đủ thời gian cho cả Kỳ A và Kỳ B.";
    errEl.hidden = false;
    resEl.hidden = true;
    return;
  }
  errEl.hidden = true;
  resEl.hidden = false;

  const unitRows = matRows.filter((r) => r.unit === unit && r.quantity !== null);
  const rowsA = unitRows.filter(pA.match);
  const rowsB = unitRows.filter(pB.match);

  const calc = (list) => {
    let inQ = 0, outQ = 0;
    list.forEach((r) => {
      if (r.quantity > 0) inQ += r.quantity;
      else if (r.quantity < 0) outQ += Math.abs(r.quantity);
    });
    return { inQ, outQ, count: list.length };
  };
  const sA = calc(rowsA);
  const sB = calc(rowsB);

  byId("comparisonSummary").innerHTML = `
    <article>
      <h3>Kỳ A · ${escapeHtml(pA.label)}</h3>
      <p>Tổng nhập: <strong>${numFmt.format(sA.inQ)} ${escapeHtml(unit)}</strong></p>
      <p>Tổng xuất: <strong>${numFmt.format(sA.outQ)} ${escapeHtml(unit)}</strong> · ${numFmt.format(sA.count)} giao dịch</p>
    </article>
    <article>
      <h3>Kỳ B · ${escapeHtml(pB.label)}</h3>
      <p>Tổng nhập: <strong>${numFmt.format(sB.inQ)} ${escapeHtml(unit)}</strong></p>
      <p>Tổng xuất: <strong>${numFmt.format(sB.outQ)} ${escapeHtml(unit)}</strong> · ${numFmt.format(sB.count)} giao dịch</p>
    </article>
  `;

  if (charts.chartCompareFlow) {
    charts.chartCompareFlow.setOption({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0 },
      grid: { left: 16, right: 16, top: 20, bottom: 38, containLabel: true },
      xAxis: { type: "category", data: ["Tổng nhập", "Tổng xuất"] },
      yAxis: { type: "value" },
      series: [
        { name: `Kỳ A (${pA.label})`, type: "bar", data: [Number(sA.inQ.toFixed(2)), Number(sA.outQ.toFixed(2))], itemStyle: { color: "#087f74", borderRadius: [6, 6, 0, 0] } },
        { name: `Kỳ B (${pB.label})`, type: "bar", data: [Number(sB.inQ.toFixed(2)), Number(sB.outQ.toFixed(2))], itemStyle: { color: "#e26038", borderRadius: [6, 6, 0, 0] } }
      ]
    }, true);
  }

  // Group-level outgoing comparison
  const grpSet = new Set([...rowsA, ...rowsB].map((r) => r.group || "Chưa phân nhóm"));
  const grpCompare = [...grpSet].map((g) => {
    const aOut = rowsA.filter((r) => (r.group || "Chưa phân nhóm") === g && r.quantity < 0).reduce((s, r) => s + Math.abs(r.quantity), 0);
    const bOut = rowsB.filter((r) => (r.group || "Chưa phân nhóm") === g && r.quantity < 0).reduce((s, r) => s + Math.abs(r.quantity), 0);
    return { name: g, a: aOut, b: bOut };
  }).filter((x) => x.a > 0 || x.b > 0).sort((a, b) => Math.max(b.a, b.b) - Math.max(a.a, a.b));

  const topGrp = grpCompare.slice(0, 10).reverse();
  if (charts.chartCompareGroups) {
    charts.chartCompareGroups.setOption({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0 },
      grid: { left: 12, right: 20, top: 14, bottom: 36, containLabel: true },
      xAxis: { type: "value" },
      yAxis: { type: "category", data: topGrp.map((x) => x.name), axisLabel: { width: 160, overflow: "truncate", fontSize: 10.5 } },
      series: [
        { name: `Kỳ A`, type: "bar", data: topGrp.map((x) => Number(x.a.toFixed(2))), itemStyle: { color: "#087f74" } },
        { name: `Kỳ B`, type: "bar", data: topGrp.map((x) => Number(x.b.toFixed(2))), itemStyle: { color: "#e26038" } }
      ]
    }, true);
  }

  const pctChange = (a, b) => (a === 0 ? "—" : `${b - a >= 0 ? "+" : ""}${pctFmt.format(((b - a) / a) * 100)}%`);
  const diffStr = (a, b) => `${b - a >= 0 ? "+" : ""}${numFmt.format(b - a)}`;

  const reportRows = [
    ["Tổng nhập kho", numFmt.format(sA.inQ), numFmt.format(sB.inQ), diffStr(sA.inQ, sB.inQ), pctChange(sA.inQ, sB.inQ), unit],
    ["Tổng xuất kho", numFmt.format(sA.outQ), numFmt.format(sB.outQ), diffStr(sA.outQ, sB.outQ), pctChange(sA.outQ, sB.outQ), unit],
    ...grpCompare.map((g) => [`Xuất · ${g.name}`, numFmt.format(g.a), numFmt.format(g.b), diffStr(g.a, g.b), pctChange(g.a, g.b), unit])
  ];
  setReportRows("compareReport", reportRows);
}

/* =========================================================
   06 / DETAILS PAGE
   ========================================================= */
function renderDetailsPage(stockRows, moveRows) {
  byId("detailZmm07Wrap").hidden = state.detailTab !== "zmm07";
  byId("detailMb51Wrap").hidden = state.detailTab !== "mb51";
  document.querySelectorAll("[data-detail-tab]").forEach((b) => {
    b.classList.toggle("daily-btn-accent", b.dataset.detailTab === state.detailTab);
  });

  setReportRows("detailZmm07", stockRows.map((r) => ({
    cells: [
      r.plant || "—", r.warehouse || "—", r.group || "—", r.code || "—", r.name || "—",
      r.batch || "—", fmtNum(r.available), fmtNum(r.blocked), fmtNum(r.total),
      r.unit || "—", r.project || "—", r.vendor || "—"
    ],
    className: r.blocked > 0 ? "row-blocked" : "",
    onClick: () => openMaterialDrawer(r._id)
  })));

  setReportRows("detailMb51", moveRows.map((r) => [
    fmtDateVN(r.date), r.warehouse || "—", r.group || "—", r.code || "—", r.name || "—",
    r.batch || "—", `${r.type || "—"} · ${r.typeText || "—"}`, r.document || "—",
    fmtNum(r.quantity), r.unit || "—",
    [r.deleted ? "Del:" + r.deleted : "", r.reversal ? "Rev:" + r.reversal : ""].filter(Boolean).join(" ") || "—"
  ]));
}

/* =========================================================
   07 / DAILY REPORT PAGE
   ========================================================= */
function getLatestMovementDate() {
  const dates = state.movements.map((r) => r.date).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : new Date().toISOString().slice(0, 10);
}

function renderDailyPage() {
  const dateInput = byId("dailyReportDate");
  if (!dateInput.value) dateInput.value = getLatestMovementDate();
  const targetDate = dateInput.value;
  const wh = byId("dailyWarehouseFilter").value;
  const grp = byId("dailyGroupFilter").value;

  byId("dailyReportHeading").textContent = `Báo cáo Kho VTP ngày ${fmtDateVN(targetDate)}`;

  const dayMoves = state.movements.filter((r) =>
    r.date === targetDate && (!wh || r.warehouse === wh) && (!grp || r.group === grp)
  );
  const dayStock = state.stock.filter((r) => (!wh || r.warehouse === wh) && (!grp || r.group === grp));

  const inList = dayMoves.filter((r) => r.quantity !== null && r.quantity > 0);
  const outList = dayMoves.filter((r) => r.quantity !== null && r.quantity < 0);
  const docs = new Set(dayMoves.map((r) => r.document).filter(Boolean));

  byId("dailyInCount").textContent = numFmt.format(inList.length);
  byId("dailyInNote").textContent = `${numFmt.format(inList.length)} dòng nhập trong ngày`;
  byId("dailyOutCount").textContent = numFmt.format(outList.length);
  byId("dailyOutNote").textContent = `${numFmt.format(outList.length)} dòng xuất trong ngày`;
  byId("dailyDocCount").textContent = numFmt.format(docs.size);

  const unitSplit = (list, abs = false) => {
    const m = new Map();
    list.forEach((r) => {
      const u = r.unit || "—";
      m.set(u, (m.get(u) || 0) + (abs ? Math.abs(r.quantity) : r.quantity));
    });
    return [...m.entries()].slice(0, 2).map(([u, v]) => `<div class="kpi-move-stat"><strong>${numFmt.format(v)}</strong><span>${escapeHtml(u)}</span></div>`).join("");
  };
  byId("dailyInUnits").innerHTML = unitSplit(inList, false);
  byId("dailyOutUnits").innerHTML = unitSplit(outList, true);
  byId("dailyStockSummary").innerHTML = renderUnitBreakdownHtml(dayStock, "total");
  byId("dailyStockSummary").className = "kpi-stock-multi";

  // Map current stock by material code for reference column
  const stockByCode = new Map();
  dayStock.forEach((r) => {
    if (!r.code || r.total === null) return;
    stockByCode.set(r.code, (stockByCode.get(r.code) || 0) + r.total);
  });

  // Group daily movements by Direction + Code + Unit (expandable rows!)
  const grouped = new Map();
  dayMoves.forEach((r) => {
    if (r.quantity === null || r.quantity === 0) return;
    const isIn = r.quantity > 0;
    const key = `${isIn ? "IN" : "OUT"}|||${r.code}|||${r.unit}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        isIn, code: r.code, name: r.name, warehouse: r.warehouse, group: r.group,
        typeText: r.typeText || r.type, unit: r.unit, total: 0, items: []
      });
    }
    const entry = grouped.get(key);
    entry.total += Math.abs(r.quantity);
    entry.items.push(r);
  });

  const heroRows = [...grouped.values()]
    .sort((a, b) => (a.isIn === b.isIn ? b.total - a.total : a.isIn ? -1 : 1))
    .map((g) => ({
      className: g.isIn ? "row-daily-in" : "row-daily-out",
      cells: [
        `${g.items.length > 1 ? "▸ " : ""}${g.isIn ? "Nhập" : "Xuất"} (${g.items.length})`,
        g.warehouse || "—",
        g.group || "—",
        g.code || "—",
        g.name || "—",
        g.typeText || "—",
        numFmt.format(g.total),
        g.unit || "—",
        stockByCode.has(g.code) ? numFmt.format(stockByCode.get(g.code)) : "—"
      ],
      details: g.items.length > 1 ? g.items.map((it) => [
        `↳ CT: ${it.document || "—"}`,
        it.warehouse || "—",
        `Lô: ${it.batch || "—"}`,
        it.code || "—",
        it.name || "—",
        `${it.type || "—"} · ${it.typeText || "—"}`,
        numFmt.format(Math.abs(it.quantity)),
        it.unit || "—",
        ""
      ]) : null
    }));
  setReportRows("dailyMovementReport", heroRows);

  // Daily stock summary table
  const stockSumMap = new Map();
  dayStock.forEach((r) => {
    const k = `${r.group || "Chưa phân nhóm"}|||${r.unit || "—"}`;
    if (!stockSumMap.has(k)) stockSumMap.set(k, { group: r.group || "Chưa phân nhóm", unit: r.unit || "—", codes: new Set(), uu: 0, blk: 0, total: 0 });
    const e = stockSumMap.get(k);
    if (r.code) e.codes.add(r.code);
    e.uu += r.available || 0;
    e.blk += r.blocked || 0;
    e.total += r.total || 0;
  });
  setReportRows("dailyStockReport", [...stockSumMap.values()]
    .sort((a, b) => b.total - a.total)
    .map((x) => [x.group, numFmt.format(x.codes.size), numFmt.format(x.uu), numFmt.format(x.blk), numFmt.format(x.total), x.unit]));
}

/* =========================================================
   Slide-over 20-Column ZMM07 Detail Drawer
   ========================================================= */
function makeMaterialKey(code, batch) {
  if (window.Warehouse3D && typeof window.Warehouse3D.makeItemKey === "function") {
    return window.Warehouse3D.makeItemKey(code, batch);
  }
  const c = String(code || "").trim();
  if (!c) return "";
  return `${c}||${String(batch || "").trim()}`;
}

function getMaterialActualStock(itemKey) {
  const matched = String(itemKey || "").includes("||")
    ? state.stock.filter((x) => makeMaterialKey(x.code, x.batch) === itemKey)
    : state.stock.filter((x) => x.code === itemKey);
  const total = matched.reduce((s, x) => s + Math.max(0, x.total || 0), 0);
  const unit = (matched.find((x) => x.unit) || {}).unit || "";
  return { total: Number(total.toFixed(4)), unit };
}

function buildAllocRowsHtml(code, actualTotal, unit, showView3d = false) {
  if (!window.Warehouse3D) return "";
  const zones = window.Warehouse3D.ZONES;
  const allocs = window.Warehouse3D.getItemAllocations(code);

  const normalized = allocs.map((al) => ({
    zoneId: al.zoneId,
    level: al.level || 0,
    qty: al.qty === null ? actualTotal : al.qty
  }));
  const sumAlloc = Number(normalized.reduce((s, a) => s + (a.qty || 0), 0).toFixed(4));
  const remain = Number((actualTotal - sumAlloc).toFixed(4));
  const over = remain < -0.0001;

  const zoneOpts = (selId) =>
    zones.map((z) => `<option value="${escapeHtml(z.id)}" ${z.id === selId ? "selected" : ""}>${escapeHtml(z.name)}</option>`).join("");

  const levelOpts = (zoneId, selLvl) => {
    const z = zones.find((x) => x.id === zoneId);
    const maxL = z ? z.levels : 0;
    if (maxL <= 1) return '<option value="0">—</option>';
    return '<option value="0">Cả kệ</option>' +
      Array.from({ length: maxL }, (_, i) => `<option value="${i + 1}" ${selLvl === i + 1 ? "selected" : ""}>Tầng ${i + 1}</option>`).join("");
  };

  const rowsHtml = normalized.map((al, idx) => {
    const maxL = zones.find((x) => x.id === al.zoneId)?.levels || 0;
    return `
      <div class="alloc-row" data-alloc-idx="${idx}">
        <select class="alloc-zone" data-alloc-code="${escapeHtml(code)}" data-alloc-field="zoneId">${zoneOpts(al.zoneId)}</select>
        <select class="alloc-level" data-alloc-code="${escapeHtml(code)}" data-alloc-field="level" ${maxL > 1 ? "" : "disabled"}>${levelOpts(al.zoneId, al.level)}</select>
        <input type="number" class="alloc-qty" data-alloc-code="${escapeHtml(code)}" data-alloc-field="qty" min="0" step="any" value="${al.qty}" title="Số lượng đặt tại vị trí này" />
        <span class="alloc-unit">${escapeHtml(unit)}</span>
        ${showView3d ? `<button type="button" class="daily-btn" style="height:28px;padding:0 8px;font-size:10.5px" data-view-alloc-zone="${escapeHtml(al.zoneId)}" data-view-alloc-level="${al.level}">3D ↗</button>` : ""}
        <button type="button" class="alloc-del" data-alloc-del="${escapeHtml(code)}" data-alloc-idx="${idx}" title="Xóa vị trí này">✕</button>
      </div>
    `;
  }).join("");

  const statusText = over
    ? `Vượt tồn thực tế ${numFmt.format(Math.abs(remain))} ${escapeHtml(unit)}!`
    : remain > 0.0001
      ? `Còn lại chưa gán: ${numFmt.format(remain)} / ${numFmt.format(actualTotal)} ${escapeHtml(unit)}`
      : `Đã phân bổ đủ ${numFmt.format(actualTotal)} ${escapeHtml(unit)}`;

  return `
    <div class="alloc-list" data-alloc-container="${escapeHtml(code)}">
      ${rowsHtml}
      <div class="alloc-actions">
        <button type="button" class="alloc-add-btn" data-alloc-add="${escapeHtml(code)}" ${actualTotal <= 0 || remain <= 0.0001 ? "disabled" : ""}>+ Thêm vị trí kệ</button>
        <span class="alloc-remain ${over ? "is-over" : ""}">${statusText}</span>
      </div>
    </div>
  `;
}

function openMaterialDrawer(rowId) {
  const r = state.stock.find((x) => x._id === Number(rowId));
  if (!r) return;
  byId("drawerTitle").textContent = r.name || r.code || "Chi tiết vật tư";

  const f = (label, val, full = false) => `
    <div class="drawer-item ${full ? "full" : ""}">
      <label>${escapeHtml(label)}</label>
      <div>${escapeHtml(val || "—")}</div>
    </div>
  `;

  const itemKey = r.code ? makeMaterialKey(r.code, r.batch) : "";
  const actual = itemKey ? getMaterialActualStock(itemKey) : { total: 0, unit: "" };

  byId("drawerBody").innerHTML = `
    ${itemKey && window.Warehouse3D ? `
      <div class="drawer-shelf-box" id="drawerAllocBox" data-code="${escapeHtml(itemKey)}">
        <div class="shelf-assign-head">
          <strong style="font-size:12px;color:var(--brand-dark)">Phân bổ vị trí kệ 3D${r.batch ? ` · Lô ${escapeHtml(r.batch)}` : ""} (Tồn thực tế: ${numFmt.format(actual.total)} ${escapeHtml(actual.unit)})</strong>
        </div>
        ${buildAllocRowsHtml(itemKey, actual.total, actual.unit, true)}
      </div>
    ` : ""}
    <div class="drawer-kpis">
      <div class="drawer-kpi"><span>Tổng tồn</span><strong>${fmtNum(r.total)}</strong><small>${escapeHtml(r.unit || "—")}</small></div>
      <div class="drawer-kpi"><span>Khả dụng (UU)</span><strong>${fmtNum(r.available)}</strong><small>${escapeHtml(r.unit || "—")}</small></div>
      <div class="drawer-kpi"><span>Tồn Block</span><strong>${fmtNum(r.blocked)}</strong><small>${escapeHtml(r.unit || "—")}</small></div>
    </div>
    <div class="drawer-section">
      <h4>Thông tin vật tư</h4>
      <div class="drawer-grid">
        ${f("Mã vật tư (Material)", r.code)}
        ${f("Lô (Batch)", r.batch)}
        ${f("Phân nhóm (Material group)", r.group)}
        ${f("Phân loại (Material type)", r.materialType)}
        ${f("Diễn giải đầy đủ", r.name, true)}
      </div>
    </div>
    <div class="drawer-section">
      <h4>Quy đổi &amp; Đơn vị</h4>
      <div class="drawer-grid">
        ${f("Đơn vị tính chính (Base unit)", r.unit)}
        ${f("HSQĐ (Conversion rate)", r.conversionRate)}
        ${f("Tồn quy đổi theo HSQĐ", fmtNum(r.altQty))}
        ${f("Đơn vị quy đổi (Alt unit)", r.altUnit)}
      </div>
    </div>
    <div class="drawer-section">
      <h4>Kho, Dự án &amp; Đối tác</h4>
      <div class="drawer-grid">
        ${f("Nhà máy (Plant)", r.plant)}
        ${f("Kho (Sloc)", r.warehouse ? `${r.warehouse} · ${r.warehouseName}` : "—")}
        ${f("Tồn kho đặc biệt", r.specialStock, true)}
        ${f("Tên dự án (Project name)", r.project, true)}
        ${f("Khách hàng (Customer)", r.customer)}
        ${f("KH nội bộ", r.internalCustomer)}
        ${f("Tên NCC (Vendor)", r.vendor, true)}
      </div>
    </div>
  `;

  byId("drawerFoot").innerHTML = `
    <button type="button" class="daily-btn" id="drawerCloseFoot">Đóng</button>
    ${r.code ? `<button type="button" class="daily-btn daily-btn-accent" id="drawerJumpMb51" data-code="${escapeHtml(r.code)}">Xem lịch sử MB51 →</button>` : ""}
  `;
  byId("drawerBackdrop").hidden = false;
  byId("detailDrawer").hidden = false;
}

function closeDrawer() {
  byId("drawerBackdrop").hidden = true;
  byId("detailDrawer").hidden = true;
}

/* =========================================================
   Shelf Assignment Modal (Tự chọn kệ để vật tư)
   ========================================================= */
let shelfAssignTab = "items";

function openShelfModal() {
  byId("shelfModalBackdrop").hidden = false;
  byId("shelfModal").hidden = false;
  renderShelfModalBody();
}

function closeShelfModal() {
  byId("shelfModalBackdrop").hidden = true;
  byId("shelfModal").hidden = true;
}

function renderShelfModalBody() {
  const body = byId("shelfModalBody");
  if (!body || !window.Warehouse3D) return;
  const zones = window.Warehouse3D.ZONES;
  const assigned = window.Warehouse3D.getAssignments();
  const q = byId("shelfAssignSearch").value.trim().toLocaleLowerCase("vi");

  document.querySelectorAll("[data-assign-tab]").forEach((btn) => {
    btn.classList.toggle("daily-btn-accent", btn.dataset.assignTab === shelfAssignTab);
  });

  const makeOptions = (selectedId, defaultLabel) =>
    `<option value="">${escapeHtml(defaultLabel)}</option>` +
    zones.map((z) => `<option value="${escapeHtml(z.id)}" ${z.id === selectedId ? "selected" : ""}>${escapeHtml(z.name)}</option>`).join("");

  const makeLevelOptions = (zoneId, selectedLevel) => {
    const z = zones.find((x) => x.id === zoneId);
    const maxL = z ? z.levels : 0;
    if (!maxL) return '<option value="0">—</option>';
    return '<option value="0">Cả kệ</option>' +
      Array.from({ length: maxL }, (_, i) => `<option value="${i + 1}" ${selectedLevel === i + 1 ? "selected" : ""}>Tầng ${i + 1}</option>`).join("");
  };

  if (shelfAssignTab === "groups") {
    const grpMap = new Map();
    state.stock.forEach((r) => {
      const g = r.group || "Chưa phân nhóm";
      grpMap.set(g, (grpMap.get(g) || 0) + 1);
    });
    const list = [...grpMap.entries()]
      .filter(([g]) => !q || g.toLocaleLowerCase("vi").includes(q))
      .sort((a, b) => b[1] - a[1]);

    body.innerHTML = list.length ? list.map(([g, cnt]) => {
      const slot = window.Warehouse3D.parseSlot(assigned.groups[g]);
      const maxL = zones.find((x) => x.id === slot.zoneId)?.levels || 0;
      return `
        <div class="shelf-assign-row ${slot.zoneId ? "is-assigned" : ""}">
          <div class="shelf-assign-info">
            <strong title="${escapeHtml(g)}">${escapeHtml(g)}</strong>
            <small>${numFmt.format(cnt)} dòng tồn kho</small>
          </div>
          <div class="shelf-assign-pickers">
            <select class="shelf-zone-sel" data-assign-group="${escapeHtml(g)}">${makeOptions(slot.zoneId, "Tự động")}</select>
            <select class="shelf-level-sel" data-assign-group-level="${escapeHtml(g)}" ${maxL ? "" : "disabled"}>${makeLevelOptions(slot.zoneId, slot.level)}</select>
          </div>
        </div>
      `;
    }).join("") : '<p class="report-empty">Không tìm thấy phân nhóm phù hợp.</p>';
    return;
  }

  // Tab: Theo Mã vật tư + Lô (tách riêng từng lô độc lập theo SL thực tế)
  const itemMap = new Map();
  state.stock.forEach((r) => {
    if (!r.code) return;
    const itemKey = makeMaterialKey(r.code, r.batch);
    if (!itemMap.has(itemKey)) {
      itemMap.set(itemKey, { itemKey, code: r.code, batch: r.batch || "", name: r.name, group: r.group || "Chưa phân nhóm", total: 0, unit: r.unit || "" });
    }
    const entry = itemMap.get(itemKey);
    entry.total = Number((entry.total + Math.max(0, r.total || 0)).toFixed(4));
    if (!entry.unit && r.unit) entry.unit = r.unit;
  });
  const items = [...itemMap.values()]
    .filter((it) => !q || it.code.toLocaleLowerCase("vi").includes(q) || it.batch.toLocaleLowerCase("vi").includes(q) || it.name.toLocaleLowerCase("vi").includes(q) || it.group.toLocaleLowerCase("vi").includes(q))
    .sort((a, b) => {
      const aSet = window.Warehouse3D.getItemAllocations(a.itemKey).length ? 1 : 0;
      const bSet = window.Warehouse3D.getItemAllocations(b.itemKey).length ? 1 : 0;
      return bSet - aSet || a.code.localeCompare(b.code, "vi") || a.batch.localeCompare(b.batch, "vi");
    });

  const shown = items.slice(0, 80);
  body.innerHTML = shown.length ? shown.map((it) => {
    const allocs = window.Warehouse3D.getItemAllocations(it.itemKey);
    const sumAlloc = Number(allocs.reduce((s, a) => s + (a.qty === null ? it.total : a.qty), 0).toFixed(4));
    const remain = Number((it.total - sumAlloc).toFixed(4));
    const pillClass = !allocs.length ? "" : (remain < -0.0001 ? "is-over" : remain <= 0.0001 ? "is-full" : "is-partial");
    const pillText = !allocs.length
      ? `Tồn: ${numFmt.format(it.total)} ${escapeHtml(it.unit)} · Tự động`
      : `${allocs.length} vị trí · ${numFmt.format(sumAlloc)}/${numFmt.format(it.total)} ${escapeHtml(it.unit)}`;

    return `
      <div class="shelf-assign-row ${allocs.length ? "is-assigned" : ""}">
        <div class="shelf-assign-head">
          <div class="shelf-assign-info">
            <strong title="${escapeHtml(it.name)}">${escapeHtml(it.code)}${it.batch ? ` · Lô ${escapeHtml(it.batch)}` : ""} · ${escapeHtml(it.name || "Chưa có tên")}</strong>
            <small>${escapeHtml(it.group)}</small>
          </div>
          <span class="shelf-stock-pill ${pillClass}">${pillText}</span>
        </div>
        ${buildAllocRowsHtml(it.itemKey, it.total, it.unit, false)}
      </div>
    `;
  }).join("") + (items.length > 80 ? `<p class="report-empty">Đang hiển thị 80/${numFmt.format(items.length)} mã/lô. Nhập từ khóa để tìm nhanh mã hoặc lô cụ thể.</p>` : "")
    : '<p class="report-empty">Không tìm thấy mã vật tư / lô phù hợp.</p>';
}

/* =========================================================
   CSV Export
   ========================================================= */
function exportCurrentCsv() {
  const page = currentPage();
  const isMove = page === "movements" || page === "compare" || (page === "details" && state.detailTab === "mb51");
  const headers = isMove ? movementHeaders : expectedLabels;
  const rows = isMove ? getFilteredMovements().map((r) => r.values) : getFilteredStock().map((r) => r.values);
  const filename = isMove ? "kho-vtp-mb51.csv" : "kho-vtp-zmm07.csv";

  const csvCell = (val) => {
    if (typeof val === "number" && Number.isFinite(val)) return `"${val}"`;
    let t = String(val ?? "");
    if (/^[\s]*[=+\-@\t\r]/.test(t)) t = "'" + t;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const csv = [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* =========================================================
   Navigation & Master Render
   ========================================================= */
function currentPage() {
  const req = location.hash.slice(1);
  return Object.prototype.hasOwnProperty.call(PAGES, req) ? req : "overview";
}

function showPage() {
  const page = currentPage();
  document.querySelectorAll(".page-view").forEach((el) => {
    el.hidden = el.dataset.view !== page;
  });
  byId("filterSection").hidden = page === "daily" || page === "warehouse3d";

  document.querySelectorAll(".side-btn[data-page]").forEach((link) => {
    const active = link.dataset.page === page;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  const [eyebrow, title, subtitle] = PAGES[page];
  byId("pageEyebrow").textContent = eyebrow;
  byId("pageTitle").textContent = title;
  byId("pageSubtitle").textContent = subtitle;
  document.title = `Kho VTP | ${title}`;

  if (window.Warehouse3D) {
    window.Warehouse3D.setVisible(page === "warehouse3d");
  }
  requestAnimationFrame(resizeVisibleCharts);
}

function populateSharedFilters() {
  const allWh = [...state.stock.map((r) => r.warehouse), ...state.movements.map((r) => r.warehouse)];
  const allGrp = [...state.stock.map((r) => r.group), ...state.movements.map((r) => r.group)];

  updateSelect(byId("warehouseFilter"), allWh, "Tất cả kho");
  updateSelect(byId("groupFilter"), allGrp, "Tất cả phân nhóm");
  updateSelect(byId("plantFilter"), state.stock.map((r) => r.plant), "Tất cả nhà máy");
  updateSelect(byId("dailyWarehouseFilter"), allWh, "Tất cả kho");
  updateSelect(byId("dailyGroupFilter"), allGrp, "Tất cả phân nhóm");

  const unitSel = byId("unitFilter");
  const prevUnit = unitSel.value;
  const units = [...new Set(state.stock.map((r) => r.unit).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  unitSel.replaceChildren();
  units.forEach((u) => unitSel.add(new Option(u, u)));
  unitSel.value = units.includes(prevUnit) ? prevUnit : (units.includes("Cái") ? "Cái" : units[0] || "");
}

function renderAll() {
  const stockRows = getFilteredStock();
  const moveRows = getFilteredMovements();

  renderOverview(stockRows, moveRows);
  renderStockPage(stockRows);
  renderMovementsPage(moveRows);
  renderProjectsPage(stockRows);
  renderComparePage();
  renderDetailsPage(stockRows, moveRows);
  renderDailyPage();

  if (window.Warehouse3D) {
    window.Warehouse3D.update({ stock: stockRows, movements: moveRows });
  }
  requestAnimationFrame(resizeVisibleCharts);
}

/* =========================================================
   Master Data Loader (ZMM07 + MB51 in Parallel)
   ========================================================= */
async function loadAllData() {
  if (state.loading) return;
  state.loading = true;
  byId("loading").classList.remove("hidden");
  byId("dataStatus").classList.remove("is-error");
  byId("dataStatus").textContent = "Đang tải Google Sheets...";

  try {
    const [zmmRes, mb51Res] = await Promise.allSettled([
      loadGvizJsonp({ gid: SHEET_GID, headers: "1" }, 20000),
      loadGvizJsonp({ sheet: "MB51", headers: "1", tq: "select E,F,I,J,M,N,O,P,S,V,W,X,AN,AO" }, 45000)
    ]);

    let errors = [];
    if (zmmRes.status === "fulfilled") {
      state.stock = parseZmm07(zmmRes.value);
      state.stockLoaded = true;
    } else {
      errors.push("ZMM07: " + zmmRes.reason.message);
    }

    if (mb51Res.status === "fulfilled") {
      state.movements = parseMb51(mb51Res.value);
      state.movementsLoaded = true;
    } else {
      errors.push("MB51: " + mb51Res.reason.message);
    }

    populateSharedFilters();
    initComparisonDefaults();
    renderAll();

    const ts = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
    byId("overviewUpdated").textContent = `Cập nhật lúc ${ts}`;

    if (errors.length) {
      byId("dataStatus").classList.add("is-error");
      byId("dataStatus").textContent = `Lỗi tải một phần (${errors[0]})`;
    } else {
      byId("dataStatus").textContent = `Google Sheets · ${numFmt.format(state.stock.length)} tồn · ${numFmt.format(state.movements.length)} MB51`;
    }
  } catch (err) {
    byId("dataStatus").classList.add("is-error");
    byId("dataStatus").textContent = "Lỗi kết nối dữ liệu";
    alert("Lỗi tải dữ liệu: " + (err.message || err));
  } finally {
    state.loading = false;
    byId("loading").classList.add("hidden");
  }
}

/* =========================================================
   Events & Bootstrap
   ========================================================= */
function registerEvents() {
  byId("refreshBtn").addEventListener("click", loadAllData);
  byId("exportCsvBtn").addEventListener("click", exportCurrentCsv);

  // Shared filters
  ["fromDate", "toDate", "warehouseFilter", "groupFilter", "stockStatusFilter", "plantFilter", "unitFilter"].forEach((id) => {
    byId(id).addEventListener("change", renderAll);
  });
  let searchTimer = null;
  byId("searchFilter").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderAll, 160);
  });

  // Sidebar quick status filters
  [["quickPositive", "positive"], ["quickBlocked", "blocked"], ["quickNonPositive", "nonpositive"]].forEach(([id, val]) => {
    byId(id).addEventListener("click", () => {
      byId("stockStatusFilter").value = val;
      renderAll();
      location.hash = "stock";
    });
  });

  byId("resetFilterBtn").addEventListener("click", () => {
    ["fromDate", "toDate", "warehouseFilter", "groupFilter", "stockStatusFilter", "plantFilter", "searchFilter"].forEach((id) => {
      byId(id).value = "";
    });
    state.selectedStockGroup = "";
    state.selectedProjectKey = "";
    renderAll();
  });

  // Stock page controls
  byId("stockGroupSelect").addEventListener("change", (e) => selectStockGroup(e.target.value));
  byId("closeStockDetails").addEventListener("click", () => selectStockGroup(""));
  byId("stockDetailsBody").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-open-stock]");
    if (tr) openMaterialDrawer(tr.dataset.openStock);
  });

  // Movements page controls
  ["trendGroup", "trendUnit", "hideFlaggedMovements"].forEach((id) => {
    byId(id).addEventListener("change", () => renderMovementsPage(getFilteredMovements()));
  });

  // Projects page controls
  ["projectDimension", "projectUnit"].forEach((id) => {
    byId(id).addEventListener("change", () => {
      state.selectedProjectKey = "";
      renderProjectsPage(getFilteredStock());
    });
  });
  byId("closeProjectDetails").addEventListener("click", () => {
    state.selectedProjectKey = "";
    renderProjectsPage(getFilteredStock());
  });
  byId("projectDetailsBody").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-open-stock]");
    if (tr) openMaterialDrawer(tr.dataset.openStock);
  });
  byId("projectReportSearch").addEventListener("input", () => renderProjectsPage(getFilteredStock()));

  // Compare page controls
  [
    "compareMode", "compareGroup", "compareMaterial", "compareUnit",
    "compareDayA", "compareDayB", "compareMonthA1", "compareMonthA2",
    "compareMonthB1", "compareMonthB2", "compareYearA", "compareYearB",
    "compareQuarterA", "compareQuarterB"
  ].forEach((id) => {
    byId(id).addEventListener("change", () => {
      renderComparePage();
      resizeVisibleCharts();
    });
  });

  // Details page tabs
  document.querySelectorAll("[data-detail-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.detailTab = btn.dataset.detailTab;
      renderDetailsPage(getFilteredStock(), getFilteredMovements());
    });
  });

  // Daily report controls
  ["dailyReportDate", "dailyWarehouseFilter", "dailyGroupFilter"].forEach((id) => {
    byId(id).addEventListener("change", renderDailyPage);
  });
  byId("btnDailyToday").addEventListener("click", () => {
    byId("dailyReportDate").value = new Date().toISOString().slice(0, 10);
    renderDailyPage();
  });
  byId("btnDailyLatest").addEventListener("click", () => {
    byId("dailyReportDate").value = getLatestMovementDate();
    renderDailyPage();
  });
  byId("btnDailyPrint").addEventListener("click", () => window.print());

  // Pagination buttons for all tables
  document.querySelectorAll("[data-pagination]").forEach((pag) => {
    pag.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = pag.dataset.pagination;
        const report = reportTables.get(id);
        if (!report) return;
        report.page += Number(btn.dataset.direction);
        renderReportPage(id);
      });
    });
  });

  function handleAllocationChange(code, containerEl, refreshCallback) {
    if (!window.Warehouse3D || !containerEl) return;
    const actual = getMaterialActualStock(code);
    const rows = [...containerEl.querySelectorAll(".alloc-row")];
    const next = [];
    let running = 0;

    rows.forEach((row) => {
      const zoneId = row.querySelector('[data-alloc-field="zoneId"]')?.value || "";
      const level = Number(row.querySelector('[data-alloc-field="level"]')?.value) || 0;
      let qty = Number(row.querySelector('[data-alloc-field="qty"]')?.value);
      if (!Number.isFinite(qty) || qty < 0) qty = 0;
      // Không cho vượt quá tồn thực tế còn lại
      const maxAllow = Math.max(0, Number((actual.total - running).toFixed(4)));
      if (qty > maxAllow) qty = maxAllow;
      running = Number((running + qty).toFixed(4));
      if (zoneId && qty > 0) next.push({ zoneId, level, qty });
    });

    window.Warehouse3D.setItemAllocations(code, next);
    refreshCallback();
  }

  function handleAllocationAdd(code, refreshCallback) {
    if (!window.Warehouse3D) return;
    const actual = getMaterialActualStock(code);
    const current = window.Warehouse3D.getItemAllocations(code).map((a) => ({
      zoneId: a.zoneId,
      level: a.level || 0,
      qty: a.qty === null ? actual.total : a.qty
    }));
    const used = current.reduce((s, a) => s + a.qty, 0);
    const remain = Number((actual.total - used).toFixed(4));
    if (remain <= 0.0001) return;

    const usedZones = new Set(current.map((a) => a.zoneId));
    const pickZone = window.Warehouse3D.ZONES.find((z) => !usedZones.has(z.id)) || window.Warehouse3D.ZONES[0];
    current.push({ zoneId: pickZone.id, level: pickZone.levels > 1 ? 1 : 0, qty: remain });
    window.Warehouse3D.setItemAllocations(code, current);
    refreshCallback();
  }

  function handleAllocationDelete(code, idx, refreshCallback) {
    if (!window.Warehouse3D) return;
    const actual = getMaterialActualStock(code);
    const current = window.Warehouse3D.getItemAllocations(code).map((a) => ({
      zoneId: a.zoneId,
      level: a.level || 0,
      qty: a.qty === null ? actual.total : a.qty
    }));
    current.splice(idx, 1);
    window.Warehouse3D.setItemAllocations(code, current);
    refreshCallback();
  }

  function refreshDrawerAllocBox(itemKey) {
    const box = byId("drawerAllocBox");
    if (!box) return;
    const actual = getMaterialActualStock(itemKey);
    const parsed = window.Warehouse3D && window.Warehouse3D.parseItemKey ? window.Warehouse3D.parseItemKey(itemKey) : { batch: "" };
    box.innerHTML = `
      <div class="shelf-assign-head">
        <strong style="font-size:12px;color:var(--brand-dark)">Phân bổ vị trí kệ 3D${parsed.batch ? ` · Lô ${escapeHtml(parsed.batch)}` : ""} (Tồn thực tế: ${numFmt.format(actual.total)} ${escapeHtml(actual.unit)})</strong>
      </div>
      ${buildAllocRowsHtml(itemKey, actual.total, actual.unit, true)}
    `;
  }

  // Drawer events
  byId("drawerClose").addEventListener("click", closeDrawer);
  byId("drawerBackdrop").addEventListener("click", closeDrawer);
  byId("detailDrawer").addEventListener("change", (e) => {
    const field = e.target.closest("[data-alloc-field]");
    if (field) {
      const code = field.dataset.allocCode;
      const container = field.closest("[data-alloc-container]");
      handleAllocationChange(code, container, () => refreshDrawerAllocBox(code));
    }
  });
  byId("detailDrawer").addEventListener("click", (e) => {
    if (e.target.closest("#drawerCloseFoot")) { closeDrawer(); return; }
    const addBtn = e.target.closest("[data-alloc-add]");
    if (addBtn) {
      handleAllocationAdd(addBtn.dataset.allocAdd, () => refreshDrawerAllocBox(addBtn.dataset.allocAdd));
      return;
    }
    const delBtn = e.target.closest("[data-alloc-del]");
    if (delBtn) {
      handleAllocationDelete(delBtn.dataset.allocDel, Number(delBtn.dataset.allocIdx), () => refreshDrawerAllocBox(delBtn.dataset.allocDel));
      return;
    }
    const viewBtn = e.target.closest("[data-view-alloc-zone]");
    if (viewBtn && window.Warehouse3D) {
      const zId = viewBtn.dataset.viewAllocZone;
      const lvl = Number(viewBtn.dataset.viewAllocLevel) || 0;
      closeDrawer();
      location.hash = "warehouse3d";
      setTimeout(() => window.Warehouse3D.focusZone(zId, lvl), 120);
      return;
    }
    const jump = e.target.closest("#drawerJumpMb51");
    if (jump) {
      closeDrawer();
      byId("searchFilter").value = jump.dataset.code;
      renderAll();
      location.hash = "movements";
    }
  });

  // Shelf Assignment Modal events
  const btnAssign = byId("btn3dAssign");
  if (btnAssign) btnAssign.addEventListener("click", openShelfModal);
  byId("shelfModalClose").addEventListener("click", closeShelfModal);
  byId("shelfModalDone").addEventListener("click", closeShelfModal);
  byId("shelfModalBackdrop").addEventListener("click", closeShelfModal);
  document.querySelectorAll("[data-assign-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      shelfAssignTab = btn.dataset.assignTab;
      renderShelfModalBody();
    });
  });
  byId("shelfAssignSearch").addEventListener("input", renderShelfModalBody);
  byId("shelfModalBody").addEventListener("click", (e) => {
    const addBtn = e.target.closest("[data-alloc-add]");
    if (addBtn) {
      handleAllocationAdd(addBtn.dataset.allocAdd, renderShelfModalBody);
      return;
    }
    const delBtn = e.target.closest("[data-alloc-del]");
    if (delBtn) {
      handleAllocationDelete(delBtn.dataset.allocDel, Number(delBtn.dataset.allocIdx), renderShelfModalBody);
    }
  });
  byId("shelfModalBody").addEventListener("change", (e) => {
    if (!window.Warehouse3D) return;
    const field = e.target.closest("[data-alloc-field]");
    if (field) {
      const code = field.dataset.allocCode;
      const container = field.closest("[data-alloc-container]");
      handleAllocationChange(code, container, renderShelfModalBody);
      return;
    }
    const row = e.target.closest(".shelf-assign-row");
    const grpSel = e.target.closest("select[data-assign-group]");
    if (grpSel) {
      window.Warehouse3D.setGroupZone(grpSel.dataset.assignGroup, grpSel.value, 0);
      renderShelfModalBody();
      return;
    }
    const grpLvlSel = e.target.closest("select[data-assign-group-level]");
    if (grpLvlSel && row) {
      const zId = row.querySelector("select[data-assign-group]")?.value || "";
      window.Warehouse3D.setGroupZone(grpLvlSel.dataset.assignGroupLevel, zId, Number(grpLvlSel.value) || 0);
    }
  });
  byId("btnResetShelves").addEventListener("click", () => {
    if (window.Warehouse3D && confirm("Đặt lại toàn bộ vị trí kệ về phân bổ tự động?")) {
      window.Warehouse3D.resetAssignments();
      renderShelfModalBody();
    }
  });
  byId("btnExportShelves").addEventListener("click", () => {
    if (!window.Warehouse3D) return;
    const json = JSON.stringify(window.Warehouse3D.getAssignments(), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "vi-tri-ke-kho-vtp.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  byId("inputImportShelves").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || !window.Warehouse3D) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        window.Warehouse3D.importAssignments(parsed);
        renderShelfModalBody();
      } catch {
        alert("File cấu hình JSON không hợp lệ.");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeDrawer();
      closeShelfModal();
    }
  });

  window.addEventListener("hashchange", () => {
    showPage();
    window.scrollTo({ top: 0, behavior: "auto" });
  });
}

window.VTPApp = {
  filterByGroup(groupName) {
    byId("groupFilter").value = groupName;
    state.selectedStockGroup = groupName;
    renderAll();
    location.hash = "stock";
  }
};

createCharts();
registerEvents();
showPage();
loadAllData();
