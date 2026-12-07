/* 3D Digital Twin — Kho VTP (Đúng sơ đồ mặt bằng thực tế 6 kệ + Gầm cầu thang) */
(function () {
  "use strict";

  const px = (x) => ((x - 208.5) * 6) / 297;
  const pz = (y) => ((y - 275.5) * 10.2) / 503;

  // Đúng 6 kệ + Gầm cầu thang theo tọa độ mặt bằng gốc
  const SHELF_SPECS = [
    { id: "ke-1", name: "Kệ 1 · 2 tầng", zone: "KHU PHÍA TRÊN (NGANG)", x1: 109, x2: 279, y1: 24, y2: 69, levels: 2, color: 0xb8895d, edge: 0x805e40, hex: "#bb8b59", labelY: 1.95, labelW: 2.15 },
    { id: "ke-2a", name: "Kệ 2A · 5 tầng", zone: "KHU GIỮA (DỌC TRÁI)", x1: 63, x2: 108, y1: 242, y2: 482, levels: 5, color: 0x6288a4, edge: 0x365c79, hex: "#527c9a", labelY: 3.05, labelW: 1.75 },
    { id: "ke-2b", name: "Kệ 2B · 5 tầng", zone: "KHU GIỮA (DỌC GIỮA-TRÁI)", x1: 151, x2: 196, y1: 242, y2: 451, levels: 5, color: 0x6288a4, edge: 0x365c79, hex: "#527c9a", labelY: 3.05, labelW: 1.75 },
    { id: "ke-2c", name: "Kệ 2C · 5 tầng", zone: "KHU GIỮA (DỌC GIỮA-PHẢI)", x1: 225, x2: 270, y1: 242, y2: 451, levels: 5, color: 0x6288a4, edge: 0x365c79, hex: "#527c9a", labelY: 3.05, labelW: 1.75 },
    { id: "ke-2d", name: "Kệ 2D · 5 tầng", zone: "KHU GIỮA (DỌC PHẢI)", x1: 313, x2: 357, y1: 242, y2: 482, levels: 5, color: 0x6288a4, edge: 0x365c79, hex: "#527c9a", labelY: 3.05, labelW: 1.75 },
    { id: "ke-2e", name: "Kệ 2E · 5 tầng", zone: "KHU PHÍA DƯỚI (NGANG)", x1: 63, x2: 357, y1: 482, y2: 527, levels: 5, color: 0x4f789a, edge: 0x2d4f6b, hex: "#426c92", labelY: 3.08, labelW: 2.2 },
    { id: "ke-3", name: "Kệ 3 · 2 tầng", zone: "NỀN TRẮNG GÓC TRÊN PHẢI", x1: 295, x2: 349, y1: 42, y2: 222, levels: 2, color: 0xe26038, edge: 0x9e3b1c, hex: "#ef805a", labelY: 1.98, labelW: 2.0, isOrange: true }
  ];

  const CAMERA_PRESETS = {
    iso: { pos: [9.3, 11.4, 13.5], target: [0, 0.55, 0] },
    top: { pos: [0.01, 17.5, 0.01], target: [0, 0, 0] },
    front: { pos: [0, 6.0, 17.0], target: [0, 0.9, 0] },
    side: { pos: [17.0, 6.0, 0], target: [0, 0.9, 0] }
  };

  const numFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

  const STORAGE_KEY = "vtp-shelf-assignments-v1";
  const ALL_ZONES = [...SHELF_SPECS];

  function loadAssignments() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { items: {}, groups: {} };
      const parsed = JSON.parse(raw);
      return {
        items: parsed && typeof parsed.items === "object" && parsed.items ? parsed.items : {},
        groups: parsed && typeof parsed.groups === "object" && parsed.groups ? parsed.groups : {}
      };
    } catch {
      return { items: {}, groups: {} };
    }
  }

  let assignments = loadAssignments();

  function saveAssignments() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(assignments)); } catch {}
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

  let activeInspectorZone = "";
  let activeInspectorLevel = 0;

  let initialized = false;
  let visible = false;
  let rafId = 0;
  let clock = null;

  let container, canvasWrap, tooltipEl, inspectorEl, inspectorBodyEl, inspectorTitleEl, inspectorZoneEl, telemetryEl;
  let scene, camera, renderer;
  let cargoGroup = null;
  let interactiveMeshes = [];
  let crateMeshes = [];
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
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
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

    // Sàn kho bê tông epoxy 6 x 10.2
    addBox(6.28, 0.14, 10.48, 0, -0.08, 0, floorMat, false);

    // Vạch sơn vàng lối đi an toàn dọc các hành lang
    [129, 210.5, 291.5].forEach((x) => {
      addBox(0.035, 0.005, 4.4, px(x), 0.003, pz(356), yellowLineMat, false);
    });
    // Vạch sơn vàng ngang hành lang chính phía trên
    addBox(5.2, 0.005, 0.035, 0, 0.003, pz(165), yellowLineMat, false);

    // Tường bao thực tế (cửa mở nằm trên tường bên trái x=60, cạnh đầu Kệ 1)
    const addWall = (w, d, x, z) => {
      addBox(w, 0.52, d, x, 0.26, z, wallMat);
      addBox(w + 0.01, 0.12, d + 0.01, x, 0.06, z, baseWallMat, false);
    };
    const leftWallLen = ((527 - 90) * 10.2) / 503;
    addWall(0.09, leftWallLen, px(60), pz((90 + 527) / 2)); // Tường trái (chừa cửa từ y=24..90)
    addWall(0.09, 10.26, px(357), 0);                       // Tường phải
    addWall(6.06, 0.09, 0, pz(527));                        // Tường dưới
    addWall(6.06, 0.09, 0, pz(24));                         // Tường trên (kín toàn bộ)

    // Vạch cảnh báo vàng-đen tại cửa ra vào bên tường trái & cánh cửa thép mở vào trong
    const hazardMat = new THREE.MeshStandardMaterial({ map: makeHazardTexture(), roughness: 0.6 });
    const doorW = ((90 - 26) * 10.2) / 503;
    addBox(0.14, 0.012, doorW, px(60), 0.006, pz((26 + 90) / 2), hazardMat, false);
    const doorPivot = new THREE.Group();
    doorPivot.position.set(px(60), 0, pz(26));
    doorPivot.rotation.y = 0.55; // Mở vào trong kho
    addBox(0.05, 1.95, doorW - 0.06, 0, 0.975, (doorW - 0.06) / 2, stdMat(0x4a6070, { roughness: 0.45, metalness: 0.45 }), true, doorPivot);
    addBox(0.09, 0.14, 0.04, 0.03, 0.95, doorW - 0.24, stdMat(0xd9e2e8, { roughness: 0.25, metalness: 0.85 }), false, doorPivot);
    scene.add(doorPivot);

    // 6 kệ thép công nghiệp có chân đế, thanh giằng chéo & mặt ván thực tế
    SHELF_SPECS.forEach((spec) => {
      const cx = px((spec.x1 + spec.x2) / 2);
      const cz = pz((spec.y1 + spec.y2) / 2);
      const w = ((spec.x2 - spec.x1) * 6) / 297;
      const d = ((spec.y2 - spec.y1) * 10.2) / 503;
      const height = spec.levels === 2 ? 1.45 : 2.65;
      const bottom = 0.18;
      const top = height;
      const board = 0.055;
      const post = 0.06;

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

      // 4 trụ thép + chân đế bắt sàn + trụ giữa nếu kệ dài
      const longSpan = Math.max(w, d);
      const midCount = longSpan > 2.4 ? 1 : 0;
      const spanPositions = midCount ? [-0.5, 0, 0.5] : [-0.5, 0.5];
      spanPositions.forEach((f) => {
        [-1, 1].forEach((side) => {
          const pxPos = isHoriz ? cx + f * (w - post) : cx + side * (w / 2 - post / 2);
          const pzPos = isHoriz ? cz + side * (d / 2 - post / 2) : cz + f * (d - post);
          addBox(post, height + 0.06, post, pxPos, height / 2 + 0.02, pzPos, postMat);
          // Bản mã chân đế
          addBox(post * 1.9, 0.02, post * 1.9, pxPos, 0.01, pzPos, steelMat, false);
        });
      });

      // Thanh giằng ngang ở 2 đầu hồi kệ
      [-0.5, 0.5].forEach((endF) => {
        for (let i = 0; i < spec.levels - 1; i++) {
          const yMid = bottom + ((top - bottom) * (i + 0.5)) / (spec.levels - 1);
          if (isHoriz) {
            addBox(0.02, 0.03, d - 0.06, cx + endF * (w - post), yMid, cz, postMat, false);
          } else {
            addBox(w - 0.06, 0.03, 0.02, cx, yMid, cz + endF * (d - post), postMat, false);
          }
        }
      });

      // Nhãn nổi
      addLabel(spec.name, cx, spec.labelY, cz, spec.labelW, spec.hex);

      // Hitbox tương tác cho từng kệ
      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.15, height + 0.3, d + 0.15),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.set(cx, height / 2, cz);
      hitMesh.userData = { zoneId: spec.id };
      scene.add(hitMesh);
      interactiveMeshes.push(hitMesh);
    });

    // Nền màu trắng góc trên bên phải có gờ nhỏ nhô lên
    const padX = px((279 + 357) / 2);
    const padZ = pz((24 + 242) / 2);
    const padW = ((357 - 279) * 6) / 297;
    const padD = ((242 - 24) * 10.2) / 503;
    const whitePadMat = stdMat(0xe6ecf0, { roughness: 0.65, metalness: 0.05 });
    const whiteCurbMat = stdMat(0xd4dde3, { roughness: 0.55, metalness: 0.08 });
    // Mặt nền trắng hơi nâng nhẹ
    addBox(padW, 0.04, padD, padX, 0.02, padZ, whitePadMat);
    // Gờ nhỏ nhô lên dọc 2 mép hở (mép trái & mép dưới hướng ra giữa kho)
    addBox(0.08, 0.13, padD, px(279) + 0.04, 0.065, padZ, whiteCurbMat);
    addBox(padW, 0.13, 0.08, padX, 0.065, pz(242) - 0.04, whiteCurbMat);
  }

  function rebuildCargoOnShelves() {
    if (!cargoGroup) return;
    while (cargoGroup.children.length) {
      cargoGroup.remove(cargoGroup.children.pop());
    }
    crateMeshes = [];
    zoneDataMap.clear();

    const rows = latestPayload.stock || [];
    const allZones = ALL_ZONES;
    const buckets = allZones.map((z) => ({
      spec: z,
      groups: new Set(),
      rows: [],
      byLevel: new Map(),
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

    rows.forEach((r) => {
      const g = r.group || "Chưa phân nhóm";
      const itemSlot = parseSlot(r.code && assignments.items[r.code]);
      const groupSlot = parseSlot(assignments.groups[g]);
      let targetId = itemSlot.zoneId || groupSlot.zoneId || autoGroupZone.get(g) || allZones[0].id;
      let targetLevel = itemSlot.zoneId ? itemSlot.level : (groupSlot.zoneId ? groupSlot.level : 0);

      const target = bucketById.get(targetId) || buckets[0];
      target.groups.add(g);
      target.rows.push({ ...r, _assignedLevel: targetLevel });
      if (!target.byLevel.has(targetLevel)) target.byLevel.set(targetLevel, []);
      target.byLevel.get(targetLevel).push(r);

      if (r.blocked && r.blocked > 0) target.blockedCount++;
      const u = r.unit || "—";
      target.units.set(u, (target.units.get(u) || 0) + (r.total || 0));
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
      const w = ((spec.x2 - spec.x1) * 6) / 297;
      const d = ((spec.y2 - spec.y1) * 10.2) / 503;
      const isHorizontal = w >= d;
      const height = spec.levels === 2 ? 1.45 : 2.65;
      const bottom = 0.18;
      const levelGap = (height - bottom) / (spec.levels - 1);
      const slotsPerLevel = isHorizontal ? Math.max(3, Math.floor(w / 0.72)) : Math.max(3, Math.floor(d / 0.72));

      // Chia dòng chưa chỉ định tầng (level 0) đều vào các tầng
      const unassigned = b.byLevel.get(0) || [];
      const levelCounts = new Array(spec.levels).fill(0);
      const levelBlocked = new Array(spec.levels).fill(false);

      for (let lvl = 1; lvl <= spec.levels; lvl++) {
        const list = b.byLevel.get(lvl) || [];
        levelCounts[lvl - 1] += list.length;
        if (list.some((x) => x.blocked > 0)) levelBlocked[lvl - 1] = true;
      }
      unassigned.forEach((r, idx) => {
        const lvlIdx = idx % spec.levels;
        levelCounts[lvlIdx]++;
        if (r.blocked > 0) levelBlocked[lvlIdx] = true;
      });

      const maxLvlCount = Math.max(...levelCounts, 1);

      if (!cardboardTexCache) {
        cardboardTexCache = {
          kraft: makeCardboardTexture("#b88a58"),
          darkKraft: makeCardboardTexture("#9e7347"),
          blueBin: makeCardboardTexture("#3b6e9c"),
          alert: makeCardboardTexture("#c96538")
        };
      }
      const palletMat = new THREE.MeshStandardMaterial({ color: 0x8a6942, roughness: 0.88 });

      for (let lvlIdx = 0; lvlIdx < spec.levels; lvlIdx++) {
        const cnt = levelCounts[lvlIdx];
        if (!cnt) continue;
        const lvlDensity = Math.min(1, Math.max(0.25, cnt / maxLvlCount));
        const boxCount = Math.max(1, Math.round(lvlDensity * slotsPerLevel));
        const shelfY = bottom + levelGap * lvlIdx;
        const baseColor = levelBlocked[lvlIdx] ? 0xe88b45 : (spec.levels === 2 ? 0xd9a875 : 0x7ba7c7);

        for (let sIdx = 0; sIdx < boxCount; sIdx++) {
          const boxH = Math.min(levelGap * 0.56, 0.28 + ((lvlIdx * 7 + sIdx * 13) % 5) * 0.028);
          const bw = isHorizontal ? (w - 0.28) / slotsPerLevel - 0.08 : w * 0.66;
          const bd = isHorizontal ? d * 0.66 : (d - 0.28) / slotsPerLevel - 0.08;
          const bx = isHorizontal
            ? cx - (w - 0.28) / 2 + ((sIdx + 0.5) * (w - 0.28)) / slotsPerLevel
            : cx;
          const bz = isHorizontal
            ? cz
            : cz - (d - 0.28) / 2 + ((sIdx + 0.5) * (d - 0.28)) / slotsPerLevel;

          // Tấm pallet gỗ mỏng bên dưới kiện hàng
          const pw = Math.max(0.2, bw + 0.04);
          const pd = Math.max(0.2, bd + 0.04);
          addBox(pw, 0.032, pd, bx, shelfY + 0.044, bz, palletMat, false, cargoGroup);

          // Thùng carton / khay nhựa có băng keo & tem mã vạch
          const tex = levelBlocked[lvlIdx]
            ? cardboardTexCache.alert
            : ((lvlIdx + sIdx) % 4 === 0 ? cardboardTexCache.blueBin : ((lvlIdx + sIdx) % 2 === 0 ? cardboardTexCache.kraft : cardboardTexCache.darkKraft));
          const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.05 });
          const crate = addBox(Math.max(0.18, bw), boxH, Math.max(0.18, bd), bx, shelfY + 0.06 + boxH / 2, bz, mat, true, cargoGroup);
          crate.rotation.y = (((lvlIdx * 3 + sIdx) % 5) - 2) * 0.025;
          crate.userData = { baseColor, density: lvlDensity, hasBlocked: levelBlocked[lvlIdx], origMap: tex };
          crateMeshes.push(crate);
        }
      }
    });

    applyXrayStyle();
    updateTelemetry(rows.length);
    if (activeInspectorZone && inspectorEl && !inspectorEl.hidden) {
      openInspector(activeInspectorZone, activeInspectorLevel);
    }
  }

  function applyXrayStyle() {
    crateMeshes.forEach((mesh) => {
      const { density, hasBlocked, origMap } = mesh.userData;
      if (xrayMode) {
        const heatColor = hasBlocked ? 0xe25038 : density > 0.65 ? 0xf59e0b : density > 0.35 ? 0x10b981 : 0x3b82f6;
        mesh.material.map = null;
        mesh.material.color.setHex(heatColor);
        mesh.material.emissive.setHex(heatColor);
        mesh.material.emissiveIntensity = 0.35;
        mesh.material.transparent = true;
        mesh.material.opacity = 0.78;
      } else {
        mesh.material.map = origMap || null;
        mesh.material.color.setHex(0xffffff);
        mesh.material.emissive.setHex(0x000000);
        mesh.material.emissiveIntensity = 0;
        mesh.material.transparent = false;
        mesh.material.opacity = 1;
      }
      mesh.material.needsUpdate = true;
    });
  }

  function updateTelemetry(totalRows) {
    if (!telemetryEl) return;
    const blockedCount = (latestPayload.stock || []).filter((r) => r.blocked > 0).length;
    const moves = (latestPayload.movements || []).length;
    telemetryEl.innerHTML = `
      <span><b>7</b> dãy kệ Kho VTP</span>
      <span><b>${numFmt.format(totalRows)}</b> dòng tồn ZMM07</span>
      <span><b>${numFmt.format(blockedCount)}</b> dòng Block</span>
      <span><b>${numFmt.format(moves)}</b> giao dịch MB51</span>
    `;
  }

  function openInspector(zoneId, levelFilter = 0) {
    const info = zoneDataMap.get(zoneId);
    if (!info || !inspectorEl) return;

    activeInspectorZone = zoneId;
    const maxLevels = info.spec.levels || 0;
    activeInspectorLevel = levelFilter >= 1 && levelFilter <= maxLevels ? levelFilter : 0;

    inspectorZoneEl.textContent = info.spec.zone;
    inspectorZoneEl.style.color = info.spec.hex;
    inspectorTitleEl.textContent = activeInspectorLevel
      ? `${info.spec.name} · Tầng ${activeInspectorLevel}`
      : info.spec.name;

    const scopedRows = activeInspectorLevel
      ? info.rows.filter((r) => r._assignedLevel === activeInspectorLevel)
      : info.rows;

    const levelTabsHtml = maxLevels > 0 ? `
      <div class="hud-level-tabs">
        <button type="button" class="hud-level-tab ${activeInspectorLevel === 0 ? "is-active" : ""}" data-3d-level="0">Tất cả (${info.rows.length})</button>
        ${Array.from({ length: maxLevels }, (_, idx) => {
          const lvl = idx + 1;
          const cnt = (info.byLevel.get(lvl) || []).length;
          return `<button type="button" class="hud-level-tab ${activeInspectorLevel === lvl ? "is-active" : ""}" data-3d-level="${lvl}">Tầng ${lvl} (${cnt})</button>`;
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

    const topItems = [...scopedRows]
      .sort((a, b) => (b.total || 0) - (a.total || 0))
      .slice(0, 14)
      .map((r) => `
        <div class="hud-item-row">
          <div>
            <strong>${escapeHtml(r.code || "—")}${r._assignedLevel ? ` · Tầng ${r._assignedLevel}` : ""}</strong>
            <small>${escapeHtml(r.name || "Chưa có tên")} · Lô ${escapeHtml(r.batch || "—")}</small>
          </div>
          <span>${numFmt.format(r.total || 0)} ${escapeHtml(r.unit || "")}</span>
        </div>
      `).join("");

    const primaryGroup = info.groups[0] || "";
    inspectorBodyEl.innerHTML = `
      ${levelTabsHtml}
      <div class="hud-chips">
        <span class="hud-chip"><strong>${numFmt.format(scopedRows.length)}</strong> dòng tồn</span>
        ${unitChips}
      </div>
      <div class="hud-section-label">${activeInspectorLevel ? `VẬT TƯ TẠI TẦNG ${activeInspectorLevel}` : "TOP VẬT TƯ TRÊN KỆ"}</div>
      <div class="hud-item-list">${topItems || '<p class="hud-empty">Chưa có vật tư nào được gán vào tầng này. Bấm "⚙ Gán kệ vật tư" để sắp xếp.</p>'}</div>
      ${primaryGroup ? `<a href="#stock" class="hud-jump-btn" data-3d-jump-group="${escapeHtml(primaryGroup)}">Mở danh sách tồn nhóm này →</a>` : ""}
    `;
    inspectorEl.hidden = false;
  }

  function bindEvents() {
    const dom = renderer.domElement;
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    dom.addEventListener("pointerdown", (e) => {
      camState.downX = e.clientX;
      camState.downY = e.clientY;
      camState.lastX = e.clientX;
      camState.lastY = e.clientY;
      if (e.button === 2) camState.panning = true;
      else camState.dragging = true;
      autoTour = false;
      const tourBtn = document.getElementById("btn3dAutoTour");
      if (tourBtn) tourBtn.classList.remove("is-active");
    });

    window.addEventListener("pointerup", (e) => {
      const moved = Math.hypot(e.clientX - camState.downX, e.clientY - camState.downY);
      if ((camState.dragging || camState.panning) && moved < 5 && visible) {
        const rect = dom.getBoundingClientRect();
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const hits = raycaster.intersectObjects(interactiveMeshes, false);
        if (hits.length) {
          openInspector(hits[0].object.userData.zoneId);
        }
      }
      camState.dragging = false;
      camState.panning = false;
    });

    dom.addEventListener("pointermove", (e) => {
      if (!visible) return;
      const dx = e.clientX - camState.lastX;
      const dy = e.clientY - camState.lastY;
      camState.lastX = e.clientX;
      camState.lastY = e.clientY;

      if (camState.dragging) {
        camState.desiredSpherical.theta -= dx * 0.0065;
        camState.desiredSpherical.phi = Math.max(0.08, Math.min(Math.PI / 2.02, camState.desiredSpherical.phi - dy * 0.0065));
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

      const rect = dom.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length) {
        const info = zoneDataMap.get(hits[0].object.userData.zoneId);
        dom.style.cursor = "pointer";
        if (tooltipEl && info) {
          tooltipEl.innerHTML = `<strong>${escapeHtml(info.spec.name)}</strong><span>${numFmt.format(info.rows.length)} dòng tồn${info.blockedCount ? " · " + info.blockedCount + " block" : ""} · Bấm để xem</span>`;
          tooltipEl.style.left = Math.min(rect.width - 210, e.clientX - rect.left + 14) + "px";
          tooltipEl.style.top = Math.max(60, e.clientY - rect.top - 10) + "px";
          tooltipEl.hidden = false;
        }
      } else {
        dom.style.cursor = "grab";
        if (tooltipEl) tooltipEl.hidden = true;
      }
    });

    dom.addEventListener("wheel", (e) => {
      e.preventDefault();
      camState.desiredSpherical.radius = Math.max(7.5, Math.min(32, camState.desiredSpherical.radius + e.deltaY * 0.015));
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
    if (closeBtn) closeBtn.addEventListener("click", () => { inspectorEl.hidden = true; });

    if (inspectorBodyEl) {
      inspectorBodyEl.addEventListener("click", (e) => {
        const lvlBtn = e.target.closest("[data-3d-level]");
        if (lvlBtn && activeInspectorZone) {
          openInspector(activeInspectorZone, Number(lvlBtn.dataset["3dLevel"]) || 0);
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
    if (!container || !canvasWrap) return;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x24323b);

    const w = canvasWrap.clientWidth || 900;
    const h = canvasWrap.clientHeight || 560;
    camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 100);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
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
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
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

    bindEvents();
    setCameraPreset("iso");
    initialized = true;
    rebuildCargoOnShelves();
  }

  window.Warehouse3D = {
    ZONES: ALL_ZONES.map((z) => ({ id: z.id, name: z.name, zone: z.zone, levels: z.levels || 0 })),
    parseSlot,
    getAssignments() {
      return { items: { ...assignments.items }, groups: { ...assignments.groups } };
    },
    getItemZone(code) {
      return (code && assignments.items[code]) || "";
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
      assignments = { items: {}, groups: {} };
      saveAssignments();
      if (initialized) rebuildCargoOnShelves();
    },
    importAssignments(data) {
      if (!data || typeof data !== "object") return false;
      const nextItems = {};
      const nextGroups = {};
      if (data.items && typeof data.items === "object") {
        Object.entries(data.items).forEach(([k, v]) => {
          const s = parseSlot(v);
          if (s.zoneId) nextItems[k] = formatSlot(s.zoneId, s.level);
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
