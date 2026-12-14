/* 3D Digital Twin — Kho VTP (Đúng sơ đồ mặt bằng thực tế 6 kệ + Gầm cầu thang) */
(function () {
  "use strict";

  const ROOM_W = 11.2;
  const px = (x) => ((x - 208.5) * ROOM_W) / 297;
  const pz = (y) => ((y - 562.5) * 10.2) / 503;

  // 9 vị trí kho chia thành từng khoang/ô kệ thực tế (bays = số kệ ghép liền nhau, levels = số tầng dọc)
  const SHELF_SPECS = [
    { id: "ke-1", name: "A1 · Kệ cửa vào (2T)", zone: "KHU A · CỬA VÀO", x1: 109, x2: 279, y1: 24, y2: 69, levels: 2, bays: 3, color: 0xb8895d, edge: 0x805e40, hex: "#bb8b59", labelY: 2.28, labelW: 2.25 },
    { id: "ke-3", name: "A2 · Kệ nền trắng (2T)", zone: "KHU A · NỀN TRẮNG", x1: 295, x2: 349, y1: 42, y2: 222, levels: 2, bays: 3, color: 0xe26038, edge: 0x9e3b1c, hex: "#ef805a", labelY: 2.3, labelW: 2.25, isOrange: true },
    { id: "san-chat-hang", name: "S1 · Sàn chất hàng", zone: "KHU SÀN · CAO 5CM", x1: 265, x2: 354, y1: 448, y2: 696, levels: 1, bays: 1, color: 0x8a9aa6, edge: 0x526370, hex: "#94a3b8", labelY: 1.45, labelW: 2.15, isPlatform: true },
    { id: "ke-2a", name: "B1 · Dọc trái (9 kệ · 5T)", zone: "KHU B · 9 KỆ × 5 TẦNG", x1: 63, x2: 108, y1: 491, y2: 1056, levels: 5, bays: 9, color: 0x6288a4, edge: 0x365c79, hex: "#527c9a", labelY: 3.68, labelW: 2.35 },
    { id: "ke-2b", name: "B2 · Giữa trái (5T)", zone: "KHU B · KỆ 5 TẦNG", x1: 165, x2: 210, y1: 751, y2: 960, levels: 5, bays: 4, color: 0x6288a4, edge: 0x365c79, hex: "#527c9a", labelY: 3.68, labelW: 1.9 },
    { id: "ke-2c", name: "B3 · Giữa phải (5T)", zone: "KHU B · KỆ 5 TẦNG", x1: 239, x2: 284, y1: 751, y2: 960, levels: 5, bays: 4, color: 0x6288a4, edge: 0x365c79, hex: "#527c9a", labelY: 3.68, labelW: 1.9 },
    { id: "ke-2d", name: "B4 · Dọc phải (5T)", zone: "KHU B · KỆ 5 TẦNG", x1: 313, x2: 357, y1: 751, y2: 1056, levels: 5, bays: 5, color: 0x6288a4, edge: 0x365c79, hex: "#527c9a", labelY: 3.68, labelW: 1.9 },
    { id: "ke-2e", name: "B5 · Ngang cuối (7 kệ · 5T)", zone: "KHU B · 7 KỆ × 5 TẦNG", x1: 63, x2: 357, y1: 1056, y2: 1101, levels: 5, bays: 7, color: 0x4f789a, edge: 0x2d4f6b, hex: "#426c92", labelY: 3.72, labelW: 2.35 },
    { id: "ke-2f", name: "B6 · Ngang đầu B3–B4 (5T)", zone: "KHU B · KỆ 5 TẦNG", x1: 239, x2: 357, y1: 706, y2: 751, levels: 5, bays: 2, color: 0x4f789a, edge: 0x2d4f6b, hex: "#426c92", labelY: 3.72, labelW: 2.25 }
  ];

  const CAMERA_PRESETS = {
    iso: { pos: [12.0, 11.4, 17.5], target: [0, 1.15, 0.5] },
    top: { pos: [0.01, 24.0, 0.01], target: [0, 0, 0] },
    front: { pos: [0, 6.2, 20.8], target: [0, 1.2, 0] },
    side: { pos: [21.5, 6.2, 0], target: [0, 1.2, 0] }
  };

  const numFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

  // Link Apps Script Web App đồng bộ vị trí kệ 3D giữa mọi máy tính & điện thoại
  const CLOUD_SYNC_URL = "https://script.google.com/macros/s/AKfycbwXlccXvdYa8E8P2eDC5azLqvYVPcJf-Zf_PI-ZW5K1h5juM0LPwHk-57mCXkHz6TLX/exec";
  const STORAGE_KEY = "vtp-shelf-assignments-v1";
  const ALL_ZONES = [...SHELF_SPECS];
  let cloudSyncTimer = null;
  let cloudStatusText = "";

  function loadAssignments() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { items: {}, groups: {}, removed: {} };
      const parsed = JSON.parse(raw);
      return {
        items: parsed && typeof parsed.items === "object" && parsed.items ? parsed.items : {},
        groups: parsed && typeof parsed.groups === "object" && parsed.groups ? parsed.groups : {},
        removed: parsed && typeof parsed.removed === "object" && parsed.removed ? parsed.removed : {}
      };
    } catch {
      return { items: {}, groups: {}, removed: {} };
    }
  }

  let assignments = loadAssignments();

  function makeItemKey(code, batch) {
    const c = String(code || "").trim();
    if (!c) return "";
    const b = String(batch || "").trim();
    return `${c}||${b}`;
  }

  function parseItemKey(key) {
    const raw = String(key || "");
    const idx = raw.indexOf("||");
    if (idx === -1) return { code: raw.trim(), batch: "" };
    return { code: raw.slice(0, idx).trim(), batch: raw.slice(idx + 2).trim() };
  }

  function buildSyncRows() {
    const stockByKey = new Map();
    const stockByCode = new Map();
    (latestPayload.stock || []).forEach((r) => {
      if (!r.code) return;
      const k = makeItemKey(r.code, r.batch);
      if (!stockByKey.has(k)) stockByKey.set(k, []);
      stockByKey.get(k).push(r);
      if (!stockByCode.has(r.code)) stockByCode.set(r.code, []);
      stockByCode.get(r.code).push(r);
    });
    const zoneById = new Map(ALL_ZONES.map((z) => [z.id, z]));
    const out = [];
    Object.entries(assignments.items || {}).forEach(([itemKey, entry]) => {
      const allocs = normalizeItemAllocations(entry);
      if (!allocs.length) return;
      const { code, batch } = parseItemKey(itemKey);
      const matchedRows = stockByKey.get(itemKey) || (!itemKey.includes("||") ? stockByCode.get(code) : null) || [];
      const sample = matchedRows[0] || {};
      const actualTotal = matchedRows.reduce((s, r) => s + Math.max(0, r.total || 0), 0);
      allocs.forEach((al) => {
        const z = zoneById.get(al.zoneId);
        const zoneName = z ? z.name : al.zoneId;
        const bayLabel = al.bay > 0 ? `Kệ ${al.bay}` : "Tất cả";
        const levelLabel = al.level > 0 ? `Tầng ${al.level}` : "Tất cả";
        const qtyVal = al.qty === null ? actualTotal : al.qty;
        out.push([
          zoneName,
          bayLabel,
          levelLabel,
          code,
          sample.name || "",
          batch || sample.batch || "",
          qtyVal,
          sample.unit || "",
          sample.group || ""
        ]);
      });
    });
    out.sort((a, b) =>
      String(a[0]).localeCompare(String(b[0]), "vi") ||
      String(a[1]).localeCompare(String(b[1]), "vi", { numeric: true }) ||
      String(a[2]).localeCompare(String(b[2]), "vi", { numeric: true }) ||
      String(a[3]).localeCompare(String(b[3]), "vi") ||
      String(a[5]).localeCompare(String(b[5]), "vi")
    );
    return out;
  }

  function saveAssignments() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(assignments)); } catch {}
    if (!CLOUD_SYNC_URL) return;
    cloudStatusText = "☁ Đang lưu lên Google Sheets...";
    updateTelemetry((latestPayload.stock || []).length);
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
      const payload = {
        items: assignments.items || {},
        groups: assignments.groups || {},
        removed: assignments.removed || {},
        rows: buildSyncRows()
      };
      fetch(CLOUD_SYNC_URL, {
        method: "POST",
        body: JSON.stringify(payload)
      })
        .then(() => {
          cloudStatusText = "☁ Đã đồng bộ Google Sheets";
          updateTelemetry((latestPayload.stock || []).length);
        })
        .catch(() => {
          cloudStatusText = "⚠ Chưa đồng bộ được Cloud (đã lưu máy này)";
          updateTelemetry((latestPayload.stock || []).length);
        });
    }, 500);
  }

  function hasAnyAssignment(obj) {
    if (!obj) return false;
    return Object.keys(obj.items || {}).length > 0 ||
      Object.keys(obj.groups || {}).length > 0 ||
      Object.keys(obj.removed || {}).length > 0;
  }

  function loadCloudAssignments() {
    if (!CLOUD_SYNC_URL) return;
    cloudStatusText = "☁ Đang tải vị trí từ Google Sheets...";
    fetch(CLOUD_SYNC_URL)
      .then((res) => res.json())
      .then((data) => {
        if (data && typeof data === "object") {
          const cloudData = {
            items: data.items && typeof data.items === "object" ? data.items : {},
            groups: data.groups && typeof data.groups === "object" ? data.groups : {},
            removed: data.removed && typeof data.removed === "object" ? data.removed : {}
          };
          // Nếu Google Sheets đang trống mà máy này đã có vị trí xếp sẵn -> tự đẩy lên Cloud
          if (!hasAnyAssignment(cloudData) && hasAnyAssignment(assignments)) {
            saveAssignments();
            return;
          }
          assignments = cloudData;
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(assignments)); } catch {}
          cloudStatusText = "☁ Đã đồng bộ Google Sheets";
          if (initialized) rebuildCargoOnShelves();
        }
      })
      .catch(() => {
        cloudStatusText = "⚠ Dùng dữ liệu cục bộ (lỗi kết nối Cloud)";
        updateTelemetry((latestPayload.stock || []).length);
      });
  }

  function validZoneId(id) {
    return ALL_ZONES.some((z) => z.id === id);
  }

  function getZoneLevels(zoneId) {
    const z = ALL_ZONES.find((x) => x.id === zoneId);
    return z && z.levels ? z.levels : 0;
  }

  function parseSlot(val) {
    if (!val || typeof val !== "string") return { zoneId: "", level: 0 };
    const [zoneId, lvlStr] = val.split(":");
    if (!validZoneId(zoneId)) return { zoneId: "", level: 0 };
    const maxLvl = getZoneLevels(zoneId);
    const lvl = Number(lvlStr);
    const level = maxLvl > 0 && Number.isInteger(lvl) && lvl >= 1 && lvl <= maxLvl ? lvl : 0;
    return { zoneId, level };
  }

  function formatSlot(zoneId, level) {
    if (!validZoneId(zoneId)) return "";
    const maxLvl = getZoneLevels(zoneId);
    const lvl = Number(level);
    if (maxLvl > 0 && Number.isInteger(lvl) && lvl >= 1 && lvl <= maxLvl) {
      return `${zoneId}:${lvl}`;
    }
    return zoneId;
  }

  function getZoneBays(zoneId) {
    const z = ALL_ZONES.find((x) => x.id === zoneId);
    return z && z.bays ? z.bays : 1;
  }

  function normalizeItemAllocations(entry) {
    if (!entry) return [];
    if (typeof entry === "string") {
      const s = parseSlot(entry);
      return s.zoneId ? [{ zoneId: s.zoneId, bay: 0, level: s.level, qty: null }] : [];
    }
    if (Array.isArray(entry)) {
      return entry
        .map((it) => {
          if (!it || !validZoneId(it.zoneId)) return null;
          const maxL = getZoneLevels(it.zoneId);
          const maxB = getZoneBays(it.zoneId);
          const lvl = maxL > 0 && Number.isInteger(Number(it.level)) && Number(it.level) >= 1 && Number(it.level) <= maxL
            ? Number(it.level)
            : 0;
          const bay = maxB > 0 && Number.isInteger(Number(it.bay)) && Number(it.bay) >= 1 && Number(it.bay) <= maxB
            ? Number(it.bay)
            : 0;
          const q = it.qty === null || it.qty === "" || it.qty === undefined ? null : Number(it.qty);
          if (q !== null && (!Number.isFinite(q) || q <= 0)) return null;
          return { zoneId: it.zoneId, bay, level: lvl, qty: q };
        })
        .filter(Boolean);
    }
    return [];
  }

  let activeInspectorZone = "";
  let activeInspectorBay = 0;
  let activeInspectorLevel = 0;
  let inspectorAddOpen = false;
  let inspectorAddSelectedKey = "";

  let initialized = false;
  let visible = false;
  let rafId = 0;
  let clock = null;
  const isMobileDevice = () =>
    (window.matchMedia && window.matchMedia("(max-width: 900px)").matches) ||
    (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);
  const sharedUnitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  let sharedCrateMats = null;

  let container, canvasWrap, tooltipEl, inspectorEl, inspectorBodyEl, inspectorTitleEl, inspectorZoneEl, telemetryEl;
  let searchInputEl, searchClearEl, searchResultsEl;
  let scene, camera, renderer;
  let cargoGroup = null;
  let highlightGroup = null;
  let cellHoverOutline = null;
  let cellSelectOutline = null;
  let interactiveMeshes = [];
  let crateMeshes = [];
  let cellDataMap = new Map();
  let searchIndex = [];
  let highlightedCrate = null;
  let highlightedKey = "";
  let zoneDataMap = new Map();
  let latestPayload = { stock: [], movements: [] };

  let xrayMode = false;
  let autoTour = false;

  const camState = {
    target: null,
    desiredTarget: null,
    spherical: { radius: 19.8, theta: 0.6, phi: 0.96 },
    desiredSpherical: { radius: 19.8, theta: 0.6, phi: 0.96 },
    dragging: false,
    panning: false,
    lastX: 0,
    lastY: 0,
    downX: 0,
    downY: 0
  };

  function escapeHtml(v) {
    return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  function setCameraPreset(name) {
    const preset = CAMERA_PRESETS[name] || CAMERA_PRESETS.iso;
    camState.desiredTarget.set(preset.target[0], preset.target[1], preset.target[2]);
    const offset = new THREE.Vector3(
      preset.pos[0] - preset.target[0],
      preset.pos[1] - preset.target[1],
      preset.pos[2] - preset.target[2]
    );
    const sph = new THREE.Spherical().setFromVector3(offset);
    camState.desiredSpherical.radius = sph.radius;
    camState.desiredSpherical.theta = sph.theta;
    camState.desiredSpherical.phi = sph.phi;
    document.querySelectorAll("#hud3dPresets .hud3d-btn").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.camPreset === name);
    });
  }

  function addBox(w, h, d, x, y, z, material, castShadow = true, parent = scene) {
    const mesh = new THREE.Mesh(sharedUnitBoxGeo, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function addLabel(text, x, y, z, width = 2.2, accentHex = "#6ad3ec") {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 100;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "rgba(10, 19, 24, 0.88)";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(4, 4, 504, 92, 17);
    else ctx.rect(4, 4, 504, 92);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#eef5f7";
    ctx.font = 'bold 28px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 53);

    const texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.position.set(x, y, z);
    sprite.scale.set(width, (width * 100) / 512, 1);
    sprite.renderOrder = 10;
    scene.add(sprite);
    return sprite;
  }

  function makeConcreteFloorTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#3c4b54";
    ctx.fillRect(0, 0, 512, 512);
    // Hạt bê tông mịn
    for (let i = 0; i < 6000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const a = 0.03 + Math.random() * 0.05;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      ctx.fillRect(x, y, 2, 2);
    }
    // Khe giãn nở sàn epoxy
    ctx.strokeStyle = "rgba(20, 30, 36, 0.35)";
    ctx.lineWidth = 2;
    for (let p = 0; p <= 512; p += 128) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 5);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeCardboardTexture(baseHex = "#b88a58") {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    // Vân giấy carton
    for (let y = 0; y < 256; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.03)";
      ctx.fillRect(0, y, 256, 1);
    }
    // Băng keo dán giữa thùng
    ctx.fillStyle = "rgba(225, 200, 155, 0.55)";
    ctx.fillRect(112, 0, 32, 256);
    // Tem mã vạch trắng góc thùng
    ctx.fillStyle = "#f2f4f5";
    ctx.fillRect(22, 28, 74, 48);
    ctx.fillStyle = "#2b353c";
    for (let bx = 28; bx < 88; bx += 5) {
      ctx.fillRect(bx, 38, (bx % 3 === 0 ? 3 : 1.5), 24);
    }
    ctx.strokeStyle = "rgba(50, 35, 20, 0.25)";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeHazardTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#eab308";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#1f2933";
    for (let i = -128; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i + 16, 0); ctx.lineTo(i - 112, 128); ctx.lineTo(i - 128, 128);
      ctx.closePath();
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 1);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  let cardboardTexCache = null;

  function makeOuterCheckerTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    const cell = 128;
    ctx.fillStyle = "#26353f";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#2c3d48";
    ctx.fillRect(0, 0, cell, cell);
    ctx.fillRect(cell, cell, cell, cell);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, cell, cell);
    ctx.strokeRect(cell, cell, cell, cell);
    ctx.strokeRect(cell, 0, cell, cell);
    ctx.strokeRect(0, cell, cell, cell);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(28, 28);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function buildExactFloorplan() {
    const stdMat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.14, ...extra });
    const floorTex = makeConcreteFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.58, metalness: 0.14 });
    const wallMat = stdMat(0x5a6e7c, { roughness: 0.85, metalness: 0.05 });
    const baseWallMat = stdMat(0x3a4b56, { roughness: 0.8, metalness: 0.08 });
    const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xeab308, transparent: true, opacity: 0.72 });
    const steelMat = stdMat(0x2d4352, { roughness: 0.38, metalness: 0.65 });
    const stairConcreteMat = stdMat(0x6f8594, { roughness: 0.78, metalness: 0.1 });
    const stairTreadMat = stdMat(0x475a67, { roughness: 0.65, metalness: 0.2 });

    // Nền caro mở rộng bao quanh nhà kho cho đỡ trống
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({ map: makeOuterCheckerTexture(), roughness: 0.92, metalness: 0.04 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.155;
    outerGround.receiveShadow = true;
    scene.add(outerGround);

    // Sàn kho bê tông epoxy 11.2 x 21.8m
    const roomDepth = ((1101 - 24) * 10.2) / 503;
    addBox(ROOM_W + 0.28, 0.14, roomDepth + 0.28, 0, -0.08, 0, floorMat, false);

    // Vạch sơn vàng lối đi an toàn dọc các hành lang (tỷ lệ 2 : 1 : 1)
    addBox(0.035, 0.005, 10.8, px(136.5), 0.003, pz(773), yellowLineMat, false);
    [224.5, 298.5].forEach((x) => {
      addBox(0.035, 0.005, 4.4, px(x), 0.003, pz(865), yellowLineMat, false);
    });
    // Vạch sơn vàng ngang hành lang chính (sát mép nền trắng y=439)
    addBox(ROOM_W - 0.8, 0.005, 0.035, 0, 0.003, pz(439), yellowLineMat, false);

    // Tường bao thấp (cao 0.20m dưới mặt tầng 1 để không che khuất & dễ bấm chọn ô tầng dưới cùng)
    const addWall = (w, d, x, z) => {
      addBox(w, 0.20, d, x, 0.10, z, wallMat);
      addBox(w + 0.015, 0.06, d + 0.015, x, 0.03, z, baseWallMat, false);
    };
    const leftWallLen = ((1101 - 90) * 10.2) / 503;
    addWall(0.11, leftWallLen, px(60), pz((90 + 1101) / 2)); // Tường trái (chừa cửa từ y=24..90)
    addWall(0.11, roomDepth + 0.08, px(357), 0);             // Tường phải
    addWall(ROOM_W + 0.08, 0.11, 0, pz(1101));               // Tường dưới
    addWall(ROOM_W + 0.08, 0.11, 0, pz(24));                 // Tường trên (kín toàn bộ)

    // Vạch cảnh báo vàng-đen tại cửa ra vào bên tường trái & cánh cửa thép mở vào trong
    const hazardMat = new THREE.MeshStandardMaterial({ map: makeHazardTexture(), roughness: 0.6 });
    const doorW = ((90 - 26) * 10.2) / 503;
    addBox(0.16, 0.014, doorW, px(60), 0.007, pz((26 + 90) / 2), hazardMat, false);
    const doorPivot = new THREE.Group();
    doorPivot.position.set(px(60), 0, pz(26));
    doorPivot.rotation.y = 0.55; // Mở vào trong kho
    addBox(0.06, 2.25, doorW - 0.06, 0, 1.125, (doorW - 0.06) / 2, stdMat(0x4a6070, { roughness: 0.45, metalness: 0.45 }), true, doorPivot);
    addBox(0.1, 0.16, 0.045, 0.035, 1.05, doorW - 0.24, stdMat(0xd9e2e8, { roughness: 0.25, metalness: 0.85 }), false, doorPivot);
    scene.add(doorPivot);

    // 8 kệ thép công nghiệp + 1 sàn thấp 5cm chất hàng
    SHELF_SPECS.forEach((spec) => {
      const cx = px((spec.x1 + spec.x2) / 2);
      const cz = pz((spec.y1 + spec.y2) / 2);
      const w = ((spec.x2 - spec.x1) * ROOM_W) / 297;
      const d = ((spec.y2 - spec.y1) * 10.2) / 503;

      // Trường hợp sàn chất hàng thấp 5cm (kế nền trắng)
      if (spec.isPlatform) {
        const platMat = stdMat(0x7c8e99, { roughness: 0.72, metalness: 0.12 });
        const trimMat = stdMat(0xd99b26, { roughness: 0.55, metalness: 0.25 });
        addBox(w, 0.06, d, cx, 0.03, cz, platMat);
        // Viền bo mép sàn 5cm
        addBox(w + 0.03, 0.064, 0.04, cx, 0.032, cz - d / 2, trimMat, false);
        addBox(w + 0.03, 0.064, 0.04, cx, 0.032, cz + d / 2, trimMat, false);
        addBox(0.04, 0.064, d, cx - w / 2, 0.032, cz, trimMat, false);
        addBox(0.04, 0.064, d, cx + w / 2, 0.032, cz, trimMat, false);
        addLabel(spec.name, cx, spec.labelY, cz, spec.labelW, spec.hex);

        const hitMesh = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.1, 1.1, d + 0.1),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitMesh.position.set(cx, 0.55, cz);
        hitMesh.userData = { zoneId: spec.id, bay: 1, level: 1, cellSize: [w, 1.0, d] };
        scene.add(hitMesh);
        interactiveMeshes.push(hitMesh);
        return;
      }

      const height = spec.levels === 2 ? 1.75 : 3.25;
      const bottom = 0.22;
      const top = height;
      const board = 0.065;
      const post = 0.075;

      const deckMat = stdMat(spec.isOrange ? 0xe26038 : (spec.levels === 2 ? 0x9e7852 : 0x5d7282), { roughness: spec.isOrange ? 0.52 : 0.78, metalness: spec.isOrange ? 0.25 : 0.1 });
      const beamMat = stdMat(spec.isOrange ? 0xf2794d : (spec.levels === 2 ? 0xc96f3a : 0xd97336), { roughness: 0.4, metalness: 0.45 });
      const postMat = stdMat(spec.edge, { roughness: 0.35, metalness: 0.68 });
      const isHoriz = w >= d;

      // Mặt tầng + thanh dầm ngang cam an toàn
      for (let i = 0; i < spec.levels; i++) {
        const y = bottom + ((top - bottom) * i) / (spec.levels - 1);
        addBox(w - 0.04, board, d - 0.04, cx, y, cz, deckMat);
        if (isHoriz) {
          addBox(w, 0.075, 0.025, cx, y - 0.015, cz + d / 2 - 0.015, beamMat);
          addBox(w, 0.075, 0.025, cx, y - 0.015, cz - d / 2 + 0.015, beamMat);
        } else {
          addBox(0.025, 0.075, d, cx + w / 2 - 0.015, y - 0.015, cz, beamMat);
          addBox(0.025, 0.075, d, cx - w / 2 + 0.015, y - 0.015, cz, beamMat);
        }
      }

      // Khung trụ thép chia rõ từng khoang/ô kệ (bays khoang × levels tầng)
      const numBays = Math.max(1, spec.bays || 1);
      const bayPost = 0.055;
      for (let bIdx = 0; bIdx <= numBays; bIdx++) {
        const f = -0.5 + bIdx / numBays;
        const pSize = (bIdx === 0 || bIdx === numBays) ? post : bayPost;
        [-1, 1].forEach((side) => {
          const pxPos = isHoriz ? cx + f * (w - post) : cx + side * (w / 2 - post / 2);
          const pzPos = isHoriz ? cz + side * (d / 2 - post / 2) : cz + f * (d - post);
          addBox(pSize, height + 0.06, pSize, pxPos, height / 2 + 0.02, pzPos, postMat);
          addBox(pSize * 1.8, 0.02, pSize * 1.8, pxPos, 0.01, pzPos, steelMat, false);
        });
        // Thanh giằng ngang chia vách từng ô kệ giữa các khoang
        for (let i = 0; i < spec.levels; i++) {
          const yBar = bottom + ((top - bottom) * i) / (spec.levels - 1);
          if (isHoriz) {
            addBox(0.022, 0.032, d - 0.06, cx + f * (w - post), yBar + 0.02, cz, postMat, false);
          } else {
            addBox(w - 0.06, 0.032, 0.022, cx, yBar + 0.02, cz + f * (d - post), postMat, false);
          }
        }
      }

      // Nhãn nổi
      addLabel(spec.name, cx, spec.labelY, cz, spec.labelW, spec.hex);

      // Hitbox tương tác cho TỪNG Ô KỆ (bay 1..numBays × level 1..levels)
      const levelGap = (top - bottom) / (spec.levels - 1);
      const baySpan = isHoriz ? (w - post) / numBays : (d - post) / numBays;
      const cellW = isHoriz ? baySpan - 0.04 : w - 0.04;
      const cellD = isHoriz ? d - 0.04 : baySpan - 0.04;
      const cellH = Math.max(0.45, levelGap - 0.04);

      for (let lvlIdx = 0; lvlIdx < spec.levels; lvlIdx++) {
        const shelfY = bottom + levelGap * lvlIdx;
        const cy = shelfY + cellH / 2 + 0.03;
        for (let bIdx = 0; bIdx < numBays; bIdx++) {
          const offset = -0.5 + (bIdx + 0.5) / numBays;
          const bx = isHoriz ? cx + offset * (w - post) : cx;
          const bz = isHoriz ? cz : cz + offset * (d - post);
          const hitMesh = new THREE.Mesh(
            sharedUnitBoxGeo,
            new THREE.MeshBasicMaterial({ visible: false })
          );
          hitMesh.scale.set(cellW, cellH, cellD);
          hitMesh.position.set(bx, cy, bz);
          hitMesh.userData = {
            zoneId: spec.id,
            bay: bIdx + 1,
            level: lvlIdx + 1,
            cellSize: [cellW, cellH, cellD]
          };
          scene.add(hitMesh);
          interactiveMeshes.push(hitMesh);
        }
      }
    });

    // Nền màu trắng góc trên bên phải (đã rút ngắn 3 ô về y=439) có gờ nhỏ nhô lên
    const padX = px((279 + 357) / 2);
    const padZ = pz((24 + 439) / 2);
    const padW = ((357 - 279) * ROOM_W) / 297;
    const padD = ((439 - 24) * 10.2) / 503;
    const whitePadMat = stdMat(0xe6ecf0, { roughness: 0.65, metalness: 0.05 });
    const whiteCurbMat = stdMat(0xd4dde3, { roughness: 0.55, metalness: 0.08 });
    // Mặt nền trắng hơi nâng nhẹ
    addBox(padW, 0.04, padD, padX, 0.02, padZ, whitePadMat);
    // Gờ nhỏ nhô lên dọc 2 mép hở (mép trái & mép dưới sát vạch vàng)
    addBox(0.08, 0.13, padD, px(279) + 0.04, 0.065, padZ, whiteCurbMat);
    addBox(padW, 0.13, 0.08, padX, 0.065, pz(439) - 0.04, whiteCurbMat);
  }

  function ensureCrateMaterials() {
    if (sharedCrateMats) return sharedCrateMats;
    if (!cardboardTexCache) {
      cardboardTexCache = {
        kraft: makeCardboardTexture("#b88a58"),
        darkKraft: makeCardboardTexture("#9e7347"),
        blueBin: makeCardboardTexture("#3b6e9c"),
        alert: makeCardboardTexture("#c96538")
      };
    }
    sharedCrateMats = {
      kraft: new THREE.MeshStandardMaterial({ map: cardboardTexCache.kraft, roughness: 0.72, metalness: 0.05 }),
      darkKraft: new THREE.MeshStandardMaterial({ map: cardboardTexCache.darkKraft, roughness: 0.72, metalness: 0.05 }),
      blueBin: new THREE.MeshStandardMaterial({ map: cardboardTexCache.blueBin, roughness: 0.72, metalness: 0.05 }),
      alert: new THREE.MeshStandardMaterial({ map: cardboardTexCache.alert, roughness: 0.72, metalness: 0.05 }),
      dim: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85, transparent: true, opacity: 0.24 }),
      highlight: new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xf59e0b, emissiveIntensity: 0.65, roughness: 0.45 }),
      heatRed: new THREE.MeshStandardMaterial({ color: 0xe25038, emissive: 0xe25038, emissiveIntensity: 0.35, transparent: true, opacity: 0.78 }),
      heatOrange: new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.35, transparent: true, opacity: 0.78 }),
      heatGreen: new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.35, transparent: true, opacity: 0.78 }),
      heatBlue: new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.35, transparent: true, opacity: 0.78 })
    };
    return sharedCrateMats;
  }

  function rebuildCargoOnShelves() {
    if (!cargoGroup) return;
    while (cargoGroup.children.length) {
      cargoGroup.remove(cargoGroup.children.pop());
    }
    crateMeshes = [];
    searchIndex = [];
    cellDataMap.clear();
    zoneDataMap.clear();

    const rows = latestPayload.stock || [];
    const allZones = ALL_ZONES;
    const buckets = allZones.map((z) => ({
      spec: z,
      groups: new Set(),
      rows: [],
      byLevel: new Map(),
      byCell: new Map(),
      blockedCount: 0,
      units: new Map()
    }));
    const bucketById = new Map(buckets.map((b) => [b.spec.id, b]));

    // Phân bổ mặc định cho những vật tư chưa được gán thủ công
    const grpCounts = new Map();
    rows.forEach((r) => {
      const g = r.group || "Chưa phân nhóm";
      grpCounts.set(g, (grpCounts.get(g) || 0) + 1);
    });
    const autoGroupZone = new Map();
    [...grpCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .forEach(([g], idx) => {
        autoGroupZone.set(g, allZones[idx % allZones.length].id);
      });

    // Gom tổng tồn thực tế theo Key = Mã vật tư + Lô để tách riêng từng lô khi sắp xếp
    const rowsByKey = new Map();
    const uncodedRows = [];
    rows.forEach((r) => {
      if (!r.code) {
        uncodedRows.push(r);
        return;
      }
      const key = makeItemKey(r.code, r.batch);
      if (!rowsByKey.has(key)) rowsByKey.set(key, []);
      rowsByKey.get(key).push(r);
    });

    function pushRowToBucket(targetId, targetBay, targetLevel, rowObj, isExplicit = false) {
      const target = bucketById.get(targetId) || buckets[0];
      const g = rowObj.group || "Chưa phân nhóm";
      target.groups.add(g);
      const entry = { ...rowObj, _assignedBay: targetBay || 0, _assignedLevel: targetLevel || 0, _isExplicit: isExplicit };
      target.rows.push(entry);
      if (!target.byLevel.has(entry._assignedLevel)) target.byLevel.set(entry._assignedLevel, []);
      target.byLevel.get(entry._assignedLevel).push(entry);
      if (entry._assignedBay > 0 && entry._assignedLevel > 0) {
        const ck = `${entry._assignedBay}:${entry._assignedLevel}`;
        if (!target.byCell.has(ck)) target.byCell.set(ck, []);
        target.byCell.get(ck).push(entry);
      }
      if (rowObj.blocked && rowObj.blocked > 0) target.blockedCount++;
      const u = rowObj.unit || "—";
      target.units.set(u, (target.units.get(u) || 0) + (rowObj.total || 0));
    }

    // Phân bổ từng cặp (Mã vật tư + Lô) độc lập theo SL thực tế
    rowsByKey.forEach((keyRows, itemKey) => {
      const sample = keyRows[0];
      const g = sample.group || "Chưa phân nhóm";
      const groupSlot = parseSlot(assignments.groups[g]);
      const defaultZoneId = groupSlot.zoneId || autoGroupZone.get(g) || allZones[0].id;
      const defaultLevel = groupSlot.zoneId ? groupSlot.level : 0;

      const allocs = normalizeItemAllocations(assignments.items[itemKey]);
      if (!allocs.length) {
        if (assignments.removed && assignments.removed[itemKey]) return;
        keyRows.forEach((r) => pushRowToBucket(defaultZoneId, 0, defaultLevel, r, false));
        return;
      }

      if (allocs.length === 1 && allocs[0].qty === null) {
        keyRows.forEach((r) => pushRowToBucket(allocs[0].zoneId, allocs[0].bay, allocs[0].level, r, true));
        return;
      }

      const actualTotal = keyRows.reduce((s, r) => s + Math.max(0, r.total || 0), 0);
      const totalBlocked = keyRows.reduce((s, r) => s + Math.max(0, r.blocked || 0), 0);
      let remaining = actualTotal;

      allocs.forEach((al) => {
        if (remaining <= 0) return;
        const want = al.qty === null ? remaining : al.qty;
        const take = Number(Math.min(want, remaining).toFixed(4));
        if (take <= 0) return;
        remaining = Number((remaining - take).toFixed(4));
        pushRowToBucket(al.zoneId, al.bay, al.level, {
          ...sample,
          total: take,
          blocked: totalBlocked > 0 && actualTotal > 0 ? Number(((totalBlocked * take) / actualTotal).toFixed(4)) : 0
        }, true);
      });

      if (remaining > 0.0001 && !(assignments.removed && assignments.removed[itemKey])) {
        pushRowToBucket(defaultZoneId, 0, defaultLevel, {
          ...sample,
          total: remaining,
          blocked: totalBlocked > 0 && actualTotal > 0 ? Number(((totalBlocked * remaining) / actualTotal).toFixed(4)) : 0
        }, false);
      }
    });

    uncodedRows.forEach((r) => {
      const g = r.group || "Chưa phân nhóm";
      const groupSlot = parseSlot(assignments.groups[g]);
      const targetId = groupSlot.zoneId || autoGroupZone.get(g) || allZones[0].id;
      const targetLevel = groupSlot.zoneId ? groupSlot.level : 0;
      pushRowToBucket(targetId, 0, targetLevel, r, false);
    });

    buckets.forEach((b) => { b.groups = [...b.groups]; });

    const maxRows = Math.max(...buckets.map((b) => b.rows.length), 1);

    buckets.forEach((b) => {
      const density = b.rows.length ? Math.min(1, Math.max(0.18, b.rows.length / maxRows)) : 0;
      zoneDataMap.set(b.spec.id, { ...b, density });

      if (!b.rows.length) return;

      // Đặt các kiện hàng theo từng tầng thực tế (Tầng 1 ở dưới cùng → Tầng N ở trên cùng)
      const spec = b.spec;
      const cx = px((spec.x1 + spec.x2) / 2);
      const cz = pz((spec.y1 + spec.y2) / 2);
      const w = ((spec.x2 - spec.x1) * ROOM_W) / 297;
      const d = ((spec.y2 - spec.y1) * 10.2) / 503;
      // Sàn chất hàng 5cm: xếp kiện hàng thành lưới 2 cột ngay trên mặt sàn
      if (spec.isPlatform) {
        cellDataMap.set(`${spec.id}|1|1`, b.rows);
        const mats = ensureCrateMaterials();
        const palletMat = new THREE.MeshStandardMaterial({ color: 0x8a6942, roughness: 0.88 });
        const cols = 2;
        const rowsGrid = 4;
        const totalSlots = cols * rowsGrid;
        const boxCount = Math.min(totalSlots, Math.max(2, Math.round(density * totalSlots)));
        const crateBuckets = Array.from({ length: boxCount }, () => []);
        b.rows.forEach((r, idx) => crateBuckets[idx % boxCount].push(r));
        const hasBlk = b.blockedCount > 0;
        const cellW = (w - 0.36) / cols;
        const cellD = (d - 0.36) / rowsGrid;

        for (let i = 0; i < boxCount; i++) {
          const cIdx = i % cols;
          const rIdx = Math.floor(i / cols);
          const bx = cx - (w - 0.36) / 2 + (cIdx + 0.5) * cellW;
          const bz = cz - (d - 0.36) / 2 + (rIdx + 0.5) * cellD;
          const bw = cellW * 0.78;
          const bd = cellD * 0.78;
          const boxH = 0.52 + ((i * 11) % 4) * 0.09;

          addBox(bw + 0.06, 0.05, bd + 0.06, bx, 0.085, bz, palletMat, false, cargoGroup);
          const origMat = hasBlk
            ? mats.alert
            : (i % 3 === 0 ? mats.blueBin : (i % 2 === 0 ? mats.kraft : mats.darkKraft));
          const crate = addBox(bw, boxH, bd, bx, 0.11 + boxH / 2, bz, origMat, !isMobileDevice(), cargoGroup);
          crate.rotation.y = ((i % 3) - 1) * 0.03;
          crate.userData = {
            baseColor: 0xb88a58,
            density,
            hasBlocked: hasBlk,
            origMat,
            zoneId: spec.id,
            zoneName: spec.name,
            level: 1,
            size: [bw, boxH, bd],
            items: crateBuckets[i]
          };
          crateMeshes.push(crate);

          crateBuckets[i].forEach((r) => {
            searchIndex.push({
              code: r.code || "",
              name: r.name || "",
              batch: r.batch || "",
              total: r.total,
              unit: r.unit || "",
              zoneId: spec.id,
              zoneName: spec.name,
              level: 1,
              crate
            });
          });
        }
        return;
      }

      const isHorizontal = w >= d;
      const height = spec.levels === 2 ? 1.75 : 3.25;
      const bottom = 0.22;
      const levelGap = (height - bottom) / (spec.levels - 1);
      const slotsPerLevel = Math.max(1, spec.bays || 3);

      // Chia chính xác từng ô (bay × level) để bấm vào ô nào hiện đúng vật tư ô đó
      const cellGrid = Array.from({ length: spec.levels }, () =>
        Array.from({ length: slotsPerLevel }, () => [])
      );
      let autoCursor = 0;

      b.rows.forEach((r) => {
        const lIdx = r._assignedLevel >= 1 && r._assignedLevel <= spec.levels ? r._assignedLevel - 1 : -1;
        const bIdx = r._assignedBay >= 1 && r._assignedBay <= slotsPerLevel ? r._assignedBay - 1 : -1;
        if (lIdx >= 0 && bIdx >= 0) {
          cellGrid[lIdx][bIdx].push(r);
        } else if (lIdx >= 0) {
          const pickBay = autoCursor % slotsPerLevel;
          autoCursor++;
          cellGrid[lIdx][pickBay].push(r);
        } else {
          const totalCells = spec.levels * slotsPerLevel;
          const slot = autoCursor % totalCells;
          autoCursor++;
          cellGrid[Math.floor(slot / slotsPerLevel)][slot % slotsPerLevel].push(r);
        }
      });

      const mats = ensureCrateMaterials();
      const palletMat = new THREE.MeshStandardMaterial({ color: 0x8a6942, roughness: 0.88 });
      const mobile = isMobileDevice();
      const maxCellCount = Math.max(1, ...cellGrid.flat().map((arr) => arr.length));

      for (let lvlIdx = 0; lvlIdx < spec.levels; lvlIdx++) {
        const shelfY = bottom + levelGap * lvlIdx;
        for (let sIdx = 0; sIdx < slotsPerLevel; sIdx++) {
          const itemsInCell = cellGrid[lvlIdx][sIdx];
          const cellKey = `${spec.id}|${sIdx + 1}|${lvlIdx + 1}`;
          cellDataMap.set(cellKey, itemsInCell);
          if (!itemsInCell.length) continue;

          const cellHasBlk = itemsInCell.some((x) => x.blocked > 0);
          const cellDensity = Math.min(1, Math.max(0.25, itemsInCell.length / maxCellCount));
          const boxH = Math.min(levelGap * 0.56, 0.28 + ((lvlIdx * 7 + sIdx * 13) % 5) * 0.028);
          const bw = isHorizontal ? (w - 0.28) / slotsPerLevel - 0.1 : w * 0.66;
          const bd = isHorizontal ? d * 0.66 : (d - 0.28) / slotsPerLevel - 0.1;
          const bx = isHorizontal
            ? cx - (w - 0.28) / 2 + ((sIdx + 0.5) * (w - 0.28)) / slotsPerLevel
            : cx;
          const bz = isHorizontal
            ? cz
            : cz - (d - 0.28) / 2 + ((sIdx + 0.5) * (d - 0.28)) / slotsPerLevel;

          const pw = Math.max(0.2, bw + 0.04);
          const pd = Math.max(0.2, bd + 0.04);
          addBox(pw, 0.032, pd, bx, shelfY + 0.044, bz, palletMat, false, cargoGroup);

          const origMat = cellHasBlk
            ? mats.alert
            : ((lvlIdx + sIdx) % 4 === 0 ? mats.blueBin : ((lvlIdx + sIdx) % 2 === 0 ? mats.kraft : mats.darkKraft));
          const crateW = Math.max(0.18, bw);
          const crateD = Math.max(0.18, bd);
          const crate = addBox(crateW, boxH, crateD, bx, shelfY + 0.06 + boxH / 2, bz, origMat, !mobile, cargoGroup);
          crate.rotation.y = (((lvlIdx * 3 + sIdx) % 5) - 2) * 0.025;
          crate.userData = {
            baseColor: 0xb88a58,
            density: cellDensity,
            hasBlocked: cellHasBlk,
            origMat,
            zoneId: spec.id,
            zoneName: spec.name,
            bay: sIdx + 1,
            level: lvlIdx + 1,
            size: [crateW, boxH, crateD],
            items: itemsInCell
          };
          crateMeshes.push(crate);

          itemsInCell.forEach((r) => {
            searchIndex.push({
              code: r.code || "",
              name: r.name || "",
              batch: r.batch || "",
              total: r.total,
              unit: r.unit || "",
              zoneId: spec.id,
              zoneName: spec.name,
              bay: sIdx + 1,
              level: lvlIdx + 1,
              crate
            });
          });
        }
      }
    });

    applyXrayStyle();
    updateTelemetry(rows.length);
    if (activeInspectorZone && inspectorEl && !inspectorEl.hidden) {
      openInspector(activeInspectorZone, activeInspectorLevel, "", activeInspectorBay);
    }
  }

  function applyXrayStyle() {
    const mats = ensureCrateMaterials();
    crateMeshes.forEach((mesh) => {
      const { density, hasBlocked, origMat } = mesh.userData;
      if (highlightedCrate) {
        mesh.material = mesh === highlightedCrate ? mats.highlight : mats.dim;
        return;
      }
      if (xrayMode) {
        mesh.material = hasBlocked
          ? mats.heatRed
          : density > 0.65
            ? mats.heatOrange
            : density > 0.35
              ? mats.heatGreen
              : mats.heatBlue;
      } else {
        mesh.material = origMat || mats.kraft;
      }
    });
  }

  function clearHighlight() {
    highlightedCrate = null;
    highlightedKey = "";
    if (highlightGroup) {
      while (highlightGroup.children.length) highlightGroup.remove(highlightGroup.children.pop());
    }
    applyXrayStyle();
  }

  function focusCrateEntry(entry) {
    if (!entry || !entry.crate) return;
    highlightedCrate = entry.crate;
    highlightedKey = makeItemKey(entry.code, entry.batch);
    autoTour = false;
    const tourBtn = document.getElementById("btn3dAutoTour");
    if (tourBtn) tourBtn.classList.remove("is-active");

    // Dựng khung viền phát sáng + mũi tên định vị nhấp nháy ngay trên thùng hàng
    if (highlightGroup) {
      while (highlightGroup.children.length) highlightGroup.remove(highlightGroup.children.pop());
      const [cw, ch, cd] = entry.crate.userData.size || [0.5, 0.35, 0.5];
      const cage = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(cw + 0.08, ch + 0.08, cd + 0.08)),
        new THREE.LineBasicMaterial({ color: 0xfacc15 })
      );
      cage.position.copy(entry.crate.position);
      cage.rotation.copy(entry.crate.rotation);
      highlightGroup.add(cage);

      // Kim chỉ vị trí nổi phía trên thùng hàng
      const pinGeo = new THREE.OctahedronGeometry(0.16, 0);
      const pinMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.set(entry.crate.position.x, entry.crate.position.y + ch / 2 + 0.42, entry.crate.position.z);
      pin.userData = { baseY: pin.position.y };
      highlightGroup.add(pin);
    }

    applyXrayStyle();

    // Bay camera focus mượt vào đúng thùng hàng
    camState.desiredTarget.copy(entry.crate.position);
    camState.desiredSpherical.radius = 5.4;
    camState.desiredSpherical.phi = 1.05;

    openInspector(entry.zoneId, entry.level, highlightedKey, entry.bay || 0);
  }

  function normalizeText(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "d")
      .toLowerCase();
  }

  function renderSearchDropdown(query) {
    if (!searchResultsEl) return;
    const rawQ = String(query || "").trim();
    const q = normalizeText(rawQ);
    if (searchClearEl) searchClearEl.hidden = !rawQ;
    if (!q) {
      searchResultsEl.hidden = true;
      clearHighlight();
      return;
    }

    // Gom theo mã + kệ + tầng (hỗ trợ gõ có dấu hoặc không dấu đều ra)
    const seen = new Set();
    const matches = [];
    for (const item of searchIndex) {
      const hit = normalizeText(item.code).includes(q) ||
        normalizeText(item.name).includes(q) ||
        normalizeText(item.batch).includes(q);
      if (!hit) continue;
      const key = `${item.code}|||${item.batch}|||${item.zoneId}|||${item.bay || 0}|||${item.level}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(item);
      if (matches.length >= 18) break;
    }

    if (!matches.length) {
      searchResultsEl.innerHTML = '<div class="hud3d-search-empty">Không tìm thấy vật tư phù hợp trên 3D.</div>';
    } else {
      searchResultsEl.innerHTML = matches.map((m, idx) => `
        <button type="button" class="hud3d-search-item" data-search-idx="${idx}">
          <div>
            <strong>${escapeHtml(m.code || "—")}${m.total !== null ? ` · ${numFmt.format(m.total)} ${escapeHtml(m.unit)}` : ""}</strong>
            <small>${escapeHtml(m.name || "Chưa có tên")}${m.batch ? " · Lô " + escapeHtml(m.batch) : ""}</small>
          </div>
          <span class="hud3d-search-loc">${escapeHtml(m.zoneName.split("·")[0].trim())}${m.zoneName.startsWith("S1") ? "" : (m.bay ? " · Ô" + m.bay : "") + " · T" + m.level}</span>
        </button>
      `).join("");
      searchResultsEl._matches = matches;
    }
    searchResultsEl.hidden = false;
  }

  function updateTelemetry(totalRows) {
    if (!telemetryEl) return;
    const blockedCount = (latestPayload.stock || []).filter((r) => r.blocked > 0).length;
    const moves = (latestPayload.movements || []).length;
    telemetryEl.innerHTML = `
      <span><b>8</b> kệ + 1 sàn chất hàng</span>
      <span><b>${numFmt.format(totalRows)}</b> dòng tồn ZMM07</span>
      <span><b>${numFmt.format(blockedCount)}</b> dòng Block</span>
      <span><b>${numFmt.format(moves)}</b> giao dịch MB51</span>
      ${cloudStatusText ? `<span>${escapeHtml(cloudStatusText)}</span>` : ""}
    `;
  }

  function getStockRemainingByKey(itemKey) {
    const matched = (latestPayload.stock || []).filter((x) => makeItemKey(x.code, x.batch) === itemKey);
    const actualTotal = Number(matched.reduce((s, x) => s + Math.max(0, x.total || 0), 0).toFixed(4));
    const unit = (matched.find((x) => x.unit) || {}).unit || "";
    const allocs = normalizeItemAllocations(assignments.items[itemKey]);
    const used = Number(allocs.reduce((s, a) => s + (a.qty === null ? actualTotal : a.qty), 0).toFixed(4));
    const remain = Math.max(0, Number((actualTotal - used).toFixed(4)));
    return { actualTotal, used, remain, unit };
  }

  function showCellOutline(outlineObj, hitMesh) {
    if (!outlineObj) return;
    if (!hitMesh) {
      outlineObj.visible = false;
      return;
    }
    const [cw, ch, cd] = hitMesh.userData.cellSize || [1, 1, 1];
    outlineObj.scale.set(cw + 0.04, ch + 0.04, cd + 0.04);
    outlineObj.position.copy(hitMesh.position);
    outlineObj.visible = true;
  }

  function highlightSelectedCellMesh(zoneId, bay, level) {
    const match = interactiveMeshes.find(
      (m) => m.userData.zoneId === zoneId && m.userData.bay === bay && m.userData.level === level
    );
    showCellOutline(cellSelectOutline, match || null);
  }

  function openInspector(zoneId, levelFilter = 0, focusKey = "", bayFilter = 0) {
    const info = zoneDataMap.get(zoneId);
    if (!info || !inspectorEl) return;

    const changedCell = activeInspectorZone !== zoneId || activeInspectorBay !== bayFilter || activeInspectorLevel !== levelFilter;
    if (changedCell) {
      inspectorAddOpen = false;
      inspectorAddSelectedKey = "";
    }

    activeInspectorZone = zoneId;
    const maxLevels = info.spec.levels || 0;
    const maxBays = info.spec.bays || 1;
    activeInspectorLevel = levelFilter >= 1 && levelFilter <= maxLevels ? levelFilter : 0;
    activeInspectorBay = bayFilter >= 1 && bayFilter <= maxBays ? bayFilter : 0;

    if (activeInspectorBay > 0 && activeInspectorLevel > 0) {
      highlightSelectedCellMesh(zoneId, activeInspectorBay, activeInspectorLevel);
    } else {
      showCellOutline(cellSelectOutline, null);
    }

    const isCellView = activeInspectorBay > 0 && activeInspectorLevel > 0;
    const shortCode = info.spec.name.split("·")[0].trim();

    inspectorZoneEl.textContent = info.spec.zone;
    inspectorZoneEl.style.color = info.spec.hex;
    inspectorTitleEl.textContent = isCellView
      ? (info.spec.isPlatform ? info.spec.name : `${shortCode} · Ô ${activeInspectorBay} · Tầng ${activeInspectorLevel}`)
      : (activeInspectorLevel ? `${info.spec.name} · Tầng ${activeInspectorLevel}` : info.spec.name);

    let scopedRows = info.rows;
    if (isCellView) {
      scopedRows = cellDataMap.get(`${zoneId}|${activeInspectorBay}|${activeInspectorLevel}`) || [];
    } else if (activeInspectorLevel) {
      scopedRows = info.rows.filter((r) => r._assignedLevel === activeInspectorLevel || (r._assignedLevel === 0 && focusKey && makeItemKey(r.code, r.batch) === focusKey));
    }

    const modeTabsHtml = (maxLevels > 1 || maxBays > 1) ? `
      <div class="hud-level-tabs">
        ${isCellView ? `<button type="button" class="hud-level-tab is-active" data-3d-cell-mode="cell">Ô ${activeInspectorBay} · T${activeInspectorLevel} (${scopedRows.length})</button>` : ""}
        <button type="button" class="hud-level-tab ${!isCellView && activeInspectorLevel === 0 ? "is-active" : ""}" data-3d-level="0">Cả kệ (${info.rows.length})</button>
        ${Array.from({ length: maxLevels }, (_, idx) => {
          const lvl = idx + 1;
          const cnt = info.rows.filter((r) => r._assignedLevel === lvl).length;
          return `<button type="button" class="hud-level-tab ${!isCellView && activeInspectorLevel === lvl ? "is-active" : ""}" data-3d-level="${lvl}">T${lvl} (${cnt})</button>`;
        }).join("")}
      </div>
    ` : "";

    const unitMap = new Map();
    scopedRows.forEach((r) => {
      const u = r.unit || "—";
      unitMap.set(u, (unitMap.get(u) || 0) + (r.total || 0));
    });
    const unitChips = [...unitMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([u, q]) => `<span class="hud-chip"><strong>${numFmt.format(q)}</strong> ${escapeHtml(u)}</span>`)
      .join("");

    const activeKey = focusKey || highlightedKey;
    const topItems = [...scopedRows]
      .sort((a, b) => {
        const aHit = activeKey && makeItemKey(a.code, a.batch) === activeKey ? 1 : 0;
        const bHit = activeKey && makeItemKey(b.code, b.batch) === activeKey ? 1 : 0;
        return bHit - aHit || (b.total || 0) - (a.total || 0);
      })
      .slice(0, 20)
      .map((r) => {
        const itemKey = makeItemKey(r.code, r.batch);
        return `
        <div class="hud-item-row ${activeKey && itemKey === activeKey ? "is-found" : ""}">
          <div style="min-width:0;flex:1">
            <strong>${escapeHtml(r.code || "—")}${!isCellView && r._assignedBay ? ` · Ô${r._assignedBay}` : ""}${!isCellView && r._assignedLevel ? ` · T${r._assignedLevel}` : ""}</strong>
            <small>${escapeHtml(r.name || "Chưa có tên")} · Lô ${escapeHtml(r.batch || "—")}</small>
          </div>
          <div class="hud-item-right">
            <span>${numFmt.format(r.total || 0)} ${escapeHtml(r.unit || "")}</span>
            ${itemKey ? `<button type="button" class="hud-item-remove" data-3d-remove-key="${escapeHtml(itemKey)}" data-3d-remove-explicit="${r._isExplicit ? "1" : "0"}" data-3d-remove-bay="${r._assignedBay || 0}" data-3d-remove-level="${r._assignedLevel || 0}" title="Xóa vật tư khỏi kệ">✕</button>` : ""}
          </div>
        </div>
      `;
      }).join("");

    // Form "+ Thêm vật tư vào ô này" ngay trong Inspector
    const targetBay = activeInspectorBay || 1;
    const targetLvl = activeInspectorLevel || 1;
    const addBoxHtml = inspectorAddOpen ? `
      <div class="hud-add-box">
        <div class="hud-add-head">
          <strong>Thêm vật tư vào ${info.spec.isPlatform ? shortCode : `${shortCode} · Ô ${targetBay} · Tầng ${targetLvl}`}</strong>
          <button type="button" id="hud3dCancelAdd">✕</button>
        </div>
        <input type="text" id="hud3dAddSearch" placeholder="Gõ mã hoặc tên vật tư..." autocomplete="off" />
        <div id="hud3dAddSuggest" class="hud-add-suggest"></div>
        <div id="hud3dAddSelected" class="hud-add-selected" hidden>
          <div class="hud-add-sel-info" id="hud3dAddSelInfo"></div>
          <div class="hud-add-qty-row">
            <input type="number" id="hud3dAddQty" min="0" step="any" placeholder="Số lượng" />
            <span id="hud3dAddUnit"></span>
            <button type="button" id="hud3dConfirmAdd" class="hud-add-save">✓ Lưu</button>
          </div>
        </div>
      </div>
    ` : `
      <div class="hud-action-row">
        <button type="button" class="hud-add-trigger" id="hud3dOpenAdd">+ Thêm vật tư vào ${info.spec.isPlatform ? shortCode : (isCellView ? `Ô ${activeInspectorBay} · T${activeInspectorLevel}` : "kệ này")}</button>
        ${scopedRows.length ? `<button type="button" class="hud-clear-btn" id="hud3dClearScope" title="Xóa toàn bộ vật tư khỏi ${isCellView ? "ô này" : "kệ này"}">🗑 Xóa hết</button>` : ""}
      </div>
    `;

    const primaryGroup = info.groups[0] || "";
    inspectorBodyEl.innerHTML = `
      ${modeTabsHtml}
      ${addBoxHtml}
      <div class="hud-chips">
        <span class="hud-chip"><strong>${numFmt.format(scopedRows.length)}</strong> dòng tồn</span>
        ${unitChips}
      </div>
      <div class="hud-section-label">${isCellView ? `VẬT TƯ TRONG Ô ${activeInspectorBay} · TẦNG ${activeInspectorLevel}` : "VẬT TƯ TRÊN KỆ"}</div>
      <div class="hud-item-list">${topItems || '<p class="hud-empty">Ô này hiện chưa có vật tư. Bấm nút "+ Thêm vật tư" ở trên để đưa hàng vào ô.</p>'}</div>
      ${primaryGroup ? `<a href="#stock" class="hud-jump-btn" data-3d-jump-group="${escapeHtml(primaryGroup)}">Mở danh sách tồn nhóm này →</a>` : ""}
    `;
    inspectorEl.hidden = false;

    if (inspectorAddOpen) {
      const inp = document.getElementById("hud3dAddSearch");
      if (inp) {
        inp.focus();
        renderInspectorAddSuggest("");
      }
    }
  }

  function renderInspectorAddSuggest(query) {
    const listEl = document.getElementById("hud3dAddSuggest");
    if (!listEl) return;
    const q = normalizeText(query);
    const seen = new Set();
    const candidates = [];
    for (const r of latestPayload.stock || []) {
      const itemKey = makeItemKey(r.code, r.batch);
      if (!itemKey || seen.has(itemKey)) continue;
      seen.add(itemKey);
      if (q && !normalizeText(r.code).includes(q) && !normalizeText(r.name).includes(q) && !normalizeText(r.batch).includes(q)) continue;
      const st = getStockRemainingByKey(itemKey);
      if (st.actualTotal <= 0) continue;
      candidates.push({ itemKey, code: r.code, batch: r.batch || "", name: r.name, ...st });
      if (candidates.length >= 16) break;
    }
    if (!candidates.length) {
      listEl.innerHTML = '<div class="hud-add-empty">Không tìm thấy mã vật tư / lô phù hợp.</div>';
      return;
    }
    listEl.innerHTML = candidates.map((c) => `
      <button type="button" class="hud-add-opt" data-add-pick="${escapeHtml(c.itemKey)}">
        <div><strong>${escapeHtml(c.code)}${c.batch ? ` · Lô ${escapeHtml(c.batch)}` : ""}</strong><small>${escapeHtml(c.name || "Chưa có tên")}</small></div>
        <span>Còn ${numFmt.format(c.remain)}/${numFmt.format(c.actualTotal)} ${escapeHtml(c.unit)}</span>
      </button>
    `).join("");
  }

  function pickInspectorAddMaterial(itemKey) {
    inspectorAddSelectedKey = itemKey;
    const { code, batch } = parseItemKey(itemKey);
    const sample = (latestPayload.stock || []).find((x) => makeItemKey(x.code, x.batch) === itemKey);
    const st = getStockRemainingByKey(itemKey);
    const selBox = document.getElementById("hud3dAddSelected");
    const infoEl = document.getElementById("hud3dAddSelInfo");
    const qtyEl = document.getElementById("hud3dAddQty");
    const unitEl = document.getElementById("hud3dAddUnit");
    const sugEl = document.getElementById("hud3dAddSuggest");
    if (!selBox || !qtyEl) return;
    infoEl.innerHTML = `<strong>${escapeHtml(code)}</strong>${batch ? ` · Lô <strong>${escapeHtml(batch)}</strong>` : ""} · ${escapeHtml(sample?.name || "")} <small>(Còn lại: ${numFmt.format(st.remain)} ${escapeHtml(st.unit)})</small>`;
    qtyEl.max = st.remain;
    qtyEl.value = st.remain > 0 ? st.remain : 0;
    if (unitEl) unitEl.textContent = st.unit;
    selBox.hidden = false;
    if (sugEl) sugEl.innerHTML = "";
    qtyEl.focus();
  }

  function commitInspectorAddMaterial() {
    if (!inspectorAddSelectedKey || !activeInspectorZone) return;
    const qtyEl = document.getElementById("hud3dAddQty");
    const st = getStockRemainingByKey(inspectorAddSelectedKey);
    let qty = Number(qtyEl && qtyEl.value);
    if (!Number.isFinite(qty) || qty <= 0) {
      alert("Vui lòng nhập số lượng lớn hơn 0.");
      return;
    }
    if (qty > st.remain) qty = st.remain;
    if (qty <= 0) {
      alert("Lô vật tư này đã được phân bổ hết số lượng tồn thực tế.");
      return;
    }

    const targetBay = activeInspectorBay || 1;
    const targetLvl = activeInspectorLevel || 1;
    const current = normalizeItemAllocations(assignments.items[inspectorAddSelectedKey]).map((a) => ({
      ...a,
      qty: a.qty === null ? st.actualTotal : a.qty
    }));

    const existing = current.find((a) => a.zoneId === activeInspectorZone && a.bay === targetBay && a.level === targetLvl);
    if (existing) {
      existing.qty = Number((existing.qty + qty).toFixed(4));
    } else {
      current.push({ zoneId: activeInspectorZone, bay: targetBay, level: targetLvl, qty });
    }

    assignments.items[inspectorAddSelectedKey] = current;
    if (assignments.removed) delete assignments.removed[inspectorAddSelectedKey];
    saveAssignments();
    inspectorAddOpen = false;
    inspectorAddSelectedKey = "";
    rebuildCargoOnShelves();
  }

  function bindEvents() {
    const dom = renderer.domElement;
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const activePointers = new Map();
    let pinchStartDist = 0;
    let pinchStartRadius = 0;
    let pinchMidX = 0;
    let pinchMidY = 0;

    dom.addEventListener("pointerdown", (e) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      if (dom.setPointerCapture) {
        try { dom.setPointerCapture(e.pointerId); } catch {}
      }
      camState.downX = e.clientX;
      camState.downY = e.clientY;
      camState.lastX = e.clientX;
      camState.lastY = e.clientY;

      if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        pinchStartRadius = camState.desiredSpherical.radius;
        pinchMidX = (pts[0].x + pts[1].x) / 2;
        pinchMidY = (pts[0].y + pts[1].y) / 2;
        camState.dragging = false;
        camState.panning = false;
      } else if (activePointers.size === 1) {
        if (e.button === 2) camState.panning = true;
        else camState.dragging = true;
      }
      autoTour = false;
      const tourBtn = document.getElementById("btn3dAutoTour");
      if (tourBtn) tourBtn.classList.remove("is-active");
    });

    function releasePointer(e) {
      const hadSingle = activePointers.size === 1 && activePointers.has(e.pointerId);
      activePointers.delete(e.pointerId);
      const moved = Math.hypot(e.clientX - camState.downX, e.clientY - camState.downY);
      if (hadSingle && (camState.dragging || camState.panning) && moved < 7 && visible) {
        const rect = dom.getBoundingClientRect();
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const hits = raycaster.intersectObjects(interactiveMeshes, false);
        if (hits.length) {
          const ud = hits[0].object.userData;
          openInspector(ud.zoneId, ud.level || 0, "", ud.bay || 0);
        }
      }
      if (activePointers.size < 2) pinchStartDist = 0;
      if (activePointers.size === 0) {
        camState.dragging = false;
        camState.panning = false;
      }
    }

    window.addEventListener("pointerup", releasePointer);
    window.addEventListener("pointercancel", releasePointer);

    dom.addEventListener("pointermove", (e) => {
      if (!visible) return;
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      }

      // Hỗ trợ 2 ngón chụm phóng to/thu nhỏ + kéo di chuyển mượt trên điện thoại
      if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        if (pinchStartDist > 0) {
          const scale = pinchStartDist / dist;
          camState.desiredSpherical.radius = Math.max(4.5, Math.min(42, pinchStartRadius * scale));
        }
        const mdx = midX - pinchMidX;
        const mdy = midY - pinchMidY;
        pinchMidX = midX;
        pinchMidY = midY;
        const panSpeed = camState.desiredSpherical.radius * 0.0014;
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const forward = new THREE.Vector3().crossVectors(camera.up, right).normalize();
        camState.desiredTarget.addScaledVector(right, -mdx * panSpeed);
        camState.desiredTarget.addScaledVector(forward, mdy * panSpeed);
        return;
      }

      const dx = e.clientX - camState.lastX;
      const dy = e.clientY - camState.lastY;
      camState.lastX = e.clientX;
      camState.lastY = e.clientY;

      if (camState.dragging) {
        const rotSpeed = e.pointerType === "touch" ? 0.0085 : 0.0065;
        camState.desiredSpherical.theta -= dx * rotSpeed;
        camState.desiredSpherical.phi = Math.max(0.08, Math.min(Math.PI / 2.02, camState.desiredSpherical.phi - dy * rotSpeed));
        return;
      }
      if (camState.panning) {
        const panSpeed = camState.desiredSpherical.radius * 0.0014;
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const forward = new THREE.Vector3().crossVectors(camera.up, right).normalize();
        camState.desiredTarget.addScaledVector(right, -dx * panSpeed);
        camState.desiredTarget.addScaledVector(forward, dy * panSpeed);
        return;
      }

      // Không raycast hover trên màn hình cảm ứng để giữ 60fps
      if (e.pointerType === "touch") return;

      const rect = dom.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length) {
        const hitMesh = hits[0].object;
        const ud = hitMesh.userData;
        const info = zoneDataMap.get(ud.zoneId);
        const cellItems = cellDataMap.get(`${ud.zoneId}|${ud.bay}|${ud.level}`) || [];
        showCellOutline(cellHoverOutline, hitMesh);
        dom.style.cursor = "pointer";
        if (tooltipEl && info) {
          const shortCode = info.spec.name.split("·")[0].trim();
          const title = info.spec.isPlatform ? info.spec.name : `${shortCode} · Ô ${ud.bay} · Tầng ${ud.level}`;
          tooltipEl.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${numFmt.format(cellItems.length)} vật tư trong ô · Bấm để xem / thêm</span>`;
          tooltipEl.style.left = Math.min(rect.width - 220, e.clientX - rect.left + 14) + "px";
          tooltipEl.style.top = Math.max(60, e.clientY - rect.top - 10) + "px";
          tooltipEl.hidden = false;
        }
      } else {
        showCellOutline(cellHoverOutline, null);
        dom.style.cursor = "grab";
        if (tooltipEl) tooltipEl.hidden = true;
      }
    });

    dom.addEventListener("wheel", (e) => {
      e.preventDefault();
      camState.desiredSpherical.radius = Math.max(4.5, Math.min(42, camState.desiredSpherical.radius + e.deltaY * 0.015));
    }, { passive: false });

    dom.addEventListener("contextmenu", (e) => e.preventDefault());

    document.querySelectorAll("#hud3dPresets .hud3d-btn").forEach((btn) => {
      btn.addEventListener("click", () => setCameraPreset(btn.dataset.camPreset));
    });

    const tourBtn = document.getElementById("btn3dAutoTour");
    if (tourBtn) {
      tourBtn.addEventListener("click", () => {
        autoTour = !autoTour;
        tourBtn.classList.toggle("is-active", autoTour);
      });
    }

    const xrayBtn = document.getElementById("btn3dXray");
    if (xrayBtn) {
      xrayBtn.addEventListener("click", () => {
        xrayMode = !xrayMode;
        xrayBtn.classList.toggle("is-active", xrayMode);
        applyXrayStyle();
      });
    }

    const fsBtn = document.getElementById("btn3dFullscreen");
    if (fsBtn && container) {
      fsBtn.addEventListener("click", () => {
        if (!document.fullscreenElement) container.requestFullscreen?.();
        else document.exitFullscreen?.();
      });
    }

    const closeBtn = document.getElementById("btn3dCloseInspector");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        inspectorEl.hidden = true;
        showCellOutline(cellSelectOutline, null);
      });
    }

    // Tìm kiếm & focus thùng hàng trên 3D
    if (searchInputEl) {
      searchInputEl.addEventListener("input", (e) => renderSearchDropdown(e.target.value));
      searchInputEl.addEventListener("focus", (e) => {
        if (e.target.value.trim()) renderSearchDropdown(e.target.value);
      });
      searchInputEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && searchResultsEl && searchResultsEl._matches && searchResultsEl._matches.length) {
          e.preventDefault();
          focusCrateEntry(searchResultsEl._matches[0]);
          searchResultsEl.hidden = true;
        }
      });
    }
    if (searchClearEl) {
      searchClearEl.addEventListener("click", () => {
        if (searchInputEl) searchInputEl.value = "";
        searchClearEl.hidden = true;
        if (searchResultsEl) searchResultsEl.hidden = true;
        clearHighlight();
      });
    }
    if (searchResultsEl) {
      searchResultsEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-search-idx]");
        if (!btn || !searchResultsEl._matches) return;
        const entry = searchResultsEl._matches[Number(btn.dataset.searchIdx)];
        if (entry) {
          if (searchInputEl) searchInputEl.value = `${entry.code} · ${entry.name}`;
          if (searchClearEl) searchClearEl.hidden = false;
          searchResultsEl.hidden = true;
          focusCrateEntry(entry);
        }
      });
    }
    document.addEventListener("click", (e) => {
      if (searchResultsEl && !e.target.closest(".hud3d-search-wrap")) {
        searchResultsEl.hidden = true;
      }
    });

    if (inspectorBodyEl) {
      inspectorBodyEl.addEventListener("input", (e) => {
        if (e.target && e.target.id === "hud3dAddSearch") {
          renderInspectorAddSuggest(e.target.value);
        }
      });
      inspectorBodyEl.addEventListener("click", (e) => {
        if (e.target.closest("#hud3dOpenAdd")) {
          inspectorAddOpen = true;
          inspectorAddSelectedKey = "";
          openInspector(activeInspectorZone, activeInspectorLevel, "", activeInspectorBay);
          return;
        }
        if (e.target.closest("#hud3dCancelAdd")) {
          inspectorAddOpen = false;
          inspectorAddSelectedKey = "";
          openInspector(activeInspectorZone, activeInspectorLevel, "", activeInspectorBay);
          return;
        }
        const pickBtn = e.target.closest("[data-add-pick]");
        if (pickBtn) {
          pickInspectorAddMaterial(pickBtn.dataset.addPick);
          return;
        }
        if (e.target.closest("#hud3dConfirmAdd")) {
          commitInspectorAddMaterial();
          return;
        }
        const remBtn = e.target.closest("[data-3d-remove-key]");
        if (remBtn && activeInspectorZone) {
          const itemKey = remBtn.dataset["3dRemoveKey"];
          const isExp = remBtn.dataset["3dRemoveExplicit"] === "1";
          const rBay = Number(remBtn.dataset["3dRemoveBay"]) || 0;
          const rLvl = Number(remBtn.dataset["3dRemoveLevel"]) || 0;
          if (!assignments.removed) assignments.removed = {};
          if (isExp) {
            const current = normalizeItemAllocations(assignments.items[itemKey]).filter(
              (a) => !(a.zoneId === activeInspectorZone && a.bay === rBay && a.level === rLvl)
            );
            if (current.length) assignments.items[itemKey] = current;
            else {
              delete assignments.items[itemKey];
              assignments.removed[itemKey] = true;
            }
          } else {
            assignments.removed[itemKey] = true;
          }
          saveAssignments();
          rebuildCargoOnShelves();
          return;
        }
        if (e.target.closest("#hud3dClearScope") && activeInspectorZone) {
          const isCell = activeInspectorBay > 0 && activeInspectorLevel > 0;
          const label = isCell ? `Ô ${activeInspectorBay} · Tầng ${activeInspectorLevel}` : "kệ này";
          if (!confirm(`Xóa toàn bộ vật tư đang hiển thị khỏi ${label}? (Dữ liệu Google Sheets không bị ảnh hưởng, bạn có thể thêm lại bất cứ lúc nào)`)) return;
          const info = zoneDataMap.get(activeInspectorZone);
          const list = isCell
            ? (cellDataMap.get(`${activeInspectorZone}|${activeInspectorBay}|${activeInspectorLevel}`) || [])
            : (info ? (activeInspectorLevel ? info.rows.filter((r) => r._assignedLevel === activeInspectorLevel) : info.rows) : []);
          if (!assignments.removed) assignments.removed = {};
          list.forEach((r) => {
            const itemKey = makeItemKey(r.code, r.batch);
            if (!itemKey) return;
            if (r._isExplicit) {
              const current = normalizeItemAllocations(assignments.items[itemKey]).filter(
                (a) => !(a.zoneId === activeInspectorZone && (!isCell || (a.bay === activeInspectorBay && a.level === activeInspectorLevel)))
              );
              if (current.length) assignments.items[itemKey] = current;
              else {
                delete assignments.items[itemKey];
                assignments.removed[itemKey] = true;
              }
            } else {
              assignments.removed[itemKey] = true;
            }
          });
          saveAssignments();
          rebuildCargoOnShelves();
          return;
        }
        const lvlBtn = e.target.closest("[data-3d-level]");
        if (lvlBtn && activeInspectorZone) {
          openInspector(activeInspectorZone, Number(lvlBtn.dataset["3dLevel"]) || 0, "", 0);
          return;
        }
        const jump = e.target.closest("[data-3d-jump-group]");
        if (jump && window.VTPApp && typeof window.VTPApp.filterByGroup === "function") {
          window.VTPApp.filterByGroup(jump.dataset["3dJumpGroup"]);
        }
      });
    }

    window.addEventListener("resize", handleResize);
  }

  function handleResize() {
    if (!initialized || !canvasWrap) return;
    const w = canvasWrap.clientWidth || 800;
    const h = canvasWrap.clientHeight || 520;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function animate() {
    if (!visible) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());

    if (autoTour) {
      camState.desiredSpherical.theta += dt * 0.22;
    }

    // Hiệu ứng nhấp nháy nổi bật cho thùng hàng đang tìm
    const t = clock.elapsedTime;
    if (highlightedCrate) {
      highlightedCrate.material.emissiveIntensity = 0.5 + Math.sin(t * 5.5) * 0.3;
    }
    if (highlightGroup && highlightGroup.children.length > 1) {
      const pin = highlightGroup.children[1];
      if (pin && pin.userData && pin.userData.baseY !== undefined) {
        pin.position.y = pin.userData.baseY + Math.sin(t * 4.5) * 0.1;
        pin.rotation.y = t * 2.4;
      }
    }

    camState.target.lerp(camState.desiredTarget, 0.08);
    camState.spherical.radius += (camState.desiredSpherical.radius - camState.spherical.radius) * 0.08;
    camState.spherical.theta += (camState.desiredSpherical.theta - camState.spherical.theta) * 0.08;
    camState.spherical.phi += (camState.desiredSpherical.phi - camState.spherical.phi) * 0.08;

    const pos = new THREE.Vector3().setFromSpherical(new THREE.Spherical(
      camState.spherical.radius,
      camState.spherical.phi,
      camState.spherical.theta
    ));
    camera.position.copy(camState.target).add(pos);
    camera.lookAt(camState.target);
    renderer.render(scene, camera);
  }

  function init() {
    if (initialized || typeof THREE === "undefined") return;
    container = document.getElementById("warehouse3dStage");
    canvasWrap = document.getElementById("warehouse3dCanvasWrap");
    tooltipEl = document.getElementById("hud3dTooltip");
    inspectorEl = document.getElementById("hud3dInspector");
    inspectorBodyEl = document.getElementById("hud3dInspectorBody");
    inspectorTitleEl = document.getElementById("hud3dInspectorTitle");
    inspectorZoneEl = document.getElementById("hud3dInspectorZone");
    telemetryEl = document.getElementById("hud3dTelemetry");
    searchInputEl = document.getElementById("hud3dSearchInput");
    searchClearEl = document.getElementById("hud3dSearchClear");
    searchResultsEl = document.getElementById("hud3dSearchResults");
    if (!container || !canvasWrap) return;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x24323b);
    scene.fog = new THREE.Fog(0x24323b, 34, 72);

    const w = canvasWrap.clientWidth || 900;
    const h = canvasWrap.clientHeight || 600;
    camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 100);

    const mobile = isMobileDevice();
    renderer = new THREE.WebGLRenderer({ antialias: !mobile, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 2));
    renderer.shadowMap.enabled = !mobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setSize(w, h, false);
    canvasWrap.appendChild(renderer.domElement);

    // Ánh sáng studio xám dịu (không chói trắng, không bị tối đen)
    scene.add(new THREE.HemisphereLight(0xeaf3f8, 0x2d3e48, 1.05));
    const sun = new THREE.DirectionalLight(0xffffff, 1.15);
    sun.position.set(-5, 11, 7);
    sun.castShadow = !mobile;
    sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xcbe0ec, 0.35);
    fill.position.set(8, 6, -8);
    scene.add(fill);

    camState.target = new THREE.Vector3(0, 0.55, 0);
    camState.desiredTarget = new THREE.Vector3(0, 0.55, 0);
    clock = new THREE.Clock();

    buildExactFloorplan();
    cargoGroup = new THREE.Group();
    scene.add(cargoGroup);
    highlightGroup = new THREE.Group();
    scene.add(highlightGroup);

    const unitEdges = new THREE.EdgesGeometry(sharedUnitBoxGeo);
    cellHoverOutline = new THREE.LineSegments(unitEdges, new THREE.LineBasicMaterial({ color: 0x38bdf8 }));
    cellHoverOutline.visible = false;
    scene.add(cellHoverOutline);

    cellSelectOutline = new THREE.LineSegments(unitEdges, new THREE.LineBasicMaterial({ color: 0xfacc15 }));
    cellSelectOutline.visible = false;
    scene.add(cellSelectOutline);

    bindEvents();
    setCameraPreset("iso");
    initialized = true;
    rebuildCargoOnShelves();
    loadCloudAssignments();
  }

  window.Warehouse3D = {
    ZONES: ALL_ZONES.map((z) => ({ id: z.id, name: z.name, zone: z.zone, levels: z.levels || 0 })),
    parseSlot,
    makeItemKey,
    parseItemKey,
    getAssignments() {
      return { items: { ...assignments.items }, groups: { ...assignments.groups } };
    },
    getItemZone(code) {
      return (code && assignments.items[code]) || "";
    },
    getItemAllocations(code) {
      return normalizeItemAllocations(code && assignments.items[code]);
    },
    setItemAllocations(code, list) {
      if (!code) return;
      const cleaned = normalizeItemAllocations(list);
      if (cleaned.length) assignments.items[code] = cleaned;
      else delete assignments.items[code];
      saveAssignments();
      if (initialized) rebuildCargoOnShelves();
    },
    getGroupZone(group) {
      return (group && assignments.groups[group]) || "";
    },
    setItemZone(code, zoneId, level = 0) {
      if (!code) return;
      const val = formatSlot(zoneId, level);
      if (val) assignments.items[code] = val;
      else delete assignments.items[code];
      saveAssignments();
      if (initialized) rebuildCargoOnShelves();
    },
    setGroupZone(group, zoneId, level = 0) {
      if (!group) return;
      const val = formatSlot(zoneId, level);
      if (val) assignments.groups[group] = val;
      else delete assignments.groups[group];
      saveAssignments();
      if (initialized) rebuildCargoOnShelves();
    },
    resetAssignments() {
      assignments = { items: {}, groups: {}, removed: {} };
      saveAssignments();
      if (initialized) rebuildCargoOnShelves();
    },
    importAssignments(data) {
      if (!data || typeof data !== "object") return false;
      const nextItems = {};
      const nextGroups = {};
      if (data.items && typeof data.items === "object") {
        Object.entries(data.items).forEach(([k, v]) => {
          const allocs = normalizeItemAllocations(v);
          if (allocs.length) nextItems[k] = allocs;
        });
      }
      if (data.groups && typeof data.groups === "object") {
        Object.entries(data.groups).forEach(([k, v]) => {
          const s = parseSlot(v);
          if (s.zoneId) nextGroups[k] = formatSlot(s.zoneId, s.level);
        });
      }
      assignments = { items: nextItems, groups: nextGroups };
      saveAssignments();
      if (initialized) rebuildCargoOnShelves();
      return true;
    },
    focusZone(zoneId, level = 0) {
      if (!initialized) init();
      const s = parseSlot(zoneId);
      const id = s.zoneId || zoneId;
      const lvl = level || s.level || 0;
      const spec = ALL_ZONES.find((z) => z.id === id);
      if (!spec) return;
      const cx = px((spec.x1 + spec.x2) / 2);
      const cz = pz((spec.y1 + spec.y2) / 2);
      camState.desiredTarget.set(cx, 1.3, cz);
      camState.desiredSpherical.radius = 10.5;
      openInspector(id, lvl);
    },
    update(payload) {
      latestPayload = payload || { stock: [], movements: [] };
      if (initialized) rebuildCargoOnShelves();
    },
    setVisible(isVis) {
      visible = Boolean(isVis);
      if (visible) {
        if (!initialized) init();
        handleResize();
        if (clock) clock.getDelta();
        cancelAnimationFrame(rafId);
        animate();
      } else {
        cancelAnimationFrame(rafId);
      }
    }
  };
})();
