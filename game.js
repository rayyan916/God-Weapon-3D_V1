/* =====================================================================
   神兵玄奇無雙 — HTML5 橫向動作無雙 RPG 核心引擎
   支援：iPhone/iPad 多點觸控防誤縮放、45度斜視角探索、三兵種妖軍、
         輕→輕→重連續技、二段跳、長按高速移動、15秒天晶必殺技、存檔讀檔
   ===================================================================== */
(() => {
  "use strict";

  const SAVE_KEY = "shenbing_musou_save_v1";
  const WORLD_W = 3200;
  const WORLD_D = 1400; // 深度（Y軸：前/後）

  // ================= 1. iPhone / iPad 防誤縮放 & 多點觸控全域防護 =================
  function installIOSAntiZoomGuards() {
    // 阻擋 iOS Safari 雙指縮放手勢
    ["gesturestart", "gesturechange", "gestureend"].forEach((evt) => {
      document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
    });

    // 雙指以上同時觸控（如左手搖桿＋右手攻擊）時，嚴禁瀏覽器觸發縮放或捲動
    document.addEventListener("touchmove", (e) => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
      }
    }, { passive: false });

    // 防止 iOS 連按兩下觸發頁面放大（例如連按跳躍二段跳或快速輕攻擊）
    let lastTouchEnd = 0;
    document.addEventListener("touchend", (e) => {
      const now = Date.now();
      if (now - lastTouchEnd <= 320) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    }, { passive: false });

    // 防止雙擊與長按選單
    document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });
    document.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("selectstart", (e) => e.preventDefault());
  }
  installIOSAntiZoomGuards();

  // ================= 2. 簡易 Web Audio API 合成音效（免外部音檔） =================
  const SFX = (() => {
    let ctx = null;
    let muted = false;

    function ensure() {
      if (muted) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    }

    function tone(freq, endFreq, dur, type = "triangle", vol = 0.14) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur);
    }

    return {
      unlock: () => ensure(),
      toggleMute: () => { muted = !muted; return muted; },
      isMuted: () => muted,
      slash: () => tone(520, 140, 0.11, "sawtooth", 0.11),
      heavy: () => { tone(240, 55, 0.22, "sawtooth", 0.18); tone(120, 40, 0.24, "square", 0.12); },
      combo: () => { tone(680, 220, 0.18, "sawtooth", 0.16); tone(980, 440, 0.22, "triangle", 0.14); },
      hit: () => tone(180, 65, 0.08, "square", 0.11),
      guard: () => tone(1250, 720, 0.12, "triangle", 0.16),
      jump: () => tone(240, 520, 0.12, "sine", 0.11),
      doubleJump: () => tone(420, 880, 0.15, "sine", 0.13),
      musou: () => {
        tone(440, 880, 0.35, "sawtooth", 0.16);
        setTimeout(() => tone(660, 1320, 0.4, "triangle", 0.16), 90);
      },
      bossRoar: () => tone(150, 48, 0.55, "sawtooth", 0.22),
      heal: () => { tone(520, 780, 0.14, "sine", 0.14); setTimeout(() => tone(780, 1040, 0.18, "sine", 0.14), 100); },
      victory: () => {
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f * 1.02, 0.25, "triangle", 0.16), i * 110));
      }
    };
  })();

  // ================= 3. 資源載入器 =================
  const ASSET_LIST = {
    bg_senluo: "assets/bg_senluo.jpg",
    hero_idle: "assets/hero_idle.png",
    hero_run: "assets/hero_run.png",
    hero_jump: "assets/hero_jump.png",
    hero_guard: "assets/hero_guard.png",
    hero_light: "assets/hero_light.png",
    hero_heavy: "assets/hero_heavy.png",
    hero_combo: "assets/hero_combo.png",
    hero_musou: "assets/hero_musou.png",
    hero_hurt: "assets/hero_hurt.png",
    hero_ko: "assets/hero_ko.png",
    boss_idle: "assets/boss_idle.png",
    boss_charge: "assets/boss_charge.png",
    boss_light: "assets/boss_light.png",
    boss_heavy: "assets/boss_heavy.png",
    boss_special: "assets/boss_special.png",
    boss_guard: "assets/boss_guard.png",
    boss_hurt: "assets/boss_hurt.png",
    boss_ko: "assets/boss_ko.png",
    enemy_xi: "assets/enemy_xi.png",
    enemy_nu: "assets/enemy_nu.png",
    enemy_spider: "assets/enemy_spider.png",
    enemy_fish: "assets/enemy_fish.png",
    enemy_centipede: "assets/enemy_centipede.png",
    enemy_tiger: "assets/enemy_tiger.png",
    enemy_eagle: "assets/enemy_eagle.png",
    enemy_pangolin: "assets/enemy_pangolin.png"
  };

  const IMG = {};
  let assetsLoaded = false;

  function preloadAssets() {
    const entries = Object.entries(ASSET_LIST);
    let done = 0;
    return new Promise((resolve) => {
      entries.forEach(([key, src]) => {
        const im = new Image();
        im.onload = im.onerror = () => {
          IMG[key] = im;
          done++;
          if (done >= entries.length) {
            assetsLoaded = true;
            resolve();
          }
        };
        im.src = src;
      });
    });
  }

  // ================= 4. 地圖據點與妖兵定義 =================
  const ZONES = [
    { id: "entry",  name: "遺跡入口", x: 380,  y: 1050, r: 340, color: "#38e8ff" },
    { id: "mist",   name: "毒霧石壇", x: 760,  y: 380,  r: 360, color: "#52f295" },
    { id: "bridge", name: "幽冥吊橋", x: 1600, y: 740,  r: 380, color: "#ffd966" },
    { id: "altar",  name: "白骨祭台", x: 2220, y: 1120, r: 360, color: "#ff9e52" },
    { id: "throne", name: "森羅王座", x: 2780, y: 420,  r: 420, color: "#ff4242", isBoss: true }
  ];

  // 三大兵種妖軍（對應步兵、騎兵/高速突擊、弓兵/遠程）
  const ENEMY_TYPES = [
    // 步兵（近戰推進）
    { key: "nu",        name: "怒無常",   troop: "步兵", img: "enemy_nu",        hp: 150, speed: 125, dmg: 38, range: 95,  h: 152, color: "#ff884d" },
    { key: "centipede", name: "蜈蚣妖",   troop: "步兵", img: "enemy_centipede", hp: 110, speed: 145, dmg: 28, range: 85,  h: 136, color: "#ff5c33" },
    { key: "pangolin",  name: "穿山甲妖", troop: "步兵", img: "enemy_pangolin",  hp: 165, speed: 115, dmg: 34, range: 88,  h: 142, color: "#7cc8e6" },
    // 騎兵／高速突擊妖兵（高速衝鋒）
    { key: "tiger",     name: "虎妖",     troop: "騎兵", img: "enemy_tiger",     hp: 185, speed: 220, dmg: 48, range: 105, h: 156, color: "#ffaa22", isRush: true },
    { key: "eagle",     name: "鷹妖",     troop: "騎兵", img: "enemy_eagle",     hp: 140, speed: 245, dmg: 42, range: 110, h: 154, color: "#d6b06b", isRush: true },
    // 弓兵／遠程妖兵（遠程射擊）
    { key: "xi",        name: "喜無常",   troop: "弓兵", img: "enemy_xi",        hp: 130, speed: 110, dmg: 32, range: 430, h: 148, color: "#c97aff", isRanged: true, projColor: "#c97aff" },
    { key: "spider",    name: "黑寡婦",   troop: "弓兵", img: "enemy_spider",    hp: 105, speed: 135, dmg: 26, range: 400, h: 138, color: "#ffe14d", isRanged: true, projColor: "#ffe14d" },
    { key: "fish",      name: "獅魚妖",   troop: "弓兵", img: "enemy_fish",      hp: 135, speed: 120, dmg: 30, range: 440, h: 146, color: "#4dffb8", isRanged: true, projColor: "#4dffb8" }
  ];

  // ================= 5. DOM 元素參考 =================
  const $ = (id) => document.getElementById(id);
  const screens = {
    title: $("screen-title"),
    select: $("screen-select"),
    stage: $("screen-stage"),
    battle: $("screen-battle")
  };
  const canvas = $("game-canvas");
  const ctx = canvas.getContext("2d");
  const miniCanvas = $("minimap-canvas");
  const miniCtx = miniCanvas.getContext("2d");

  // ================= 6. 遊戲狀態 =================
  let gameRunning = false;
  let gamePaused = false;
  let rafId = null;
  let lastTime = 0;

  const state = {
    elapsed: 0,
    ko: 0,
    chain: 0,
    maxChain: 0,
    chainTimer: 0,
    healItems: 5,
    bossTriggered: false,
    bossDefeated: false,
    shakeTimer: 0,
    shakePower: 0,
    bannerTimer: 0,
    spawnTimer: 0,
    visitedZones: new Set(["entry"]),
    camera: { x: 0, y: 0 },
    hero: null,
    boss: null,
    enemies: [],
    projectiles: [],
    effects: [],
    floats: [],
    pillars: []
  };

  function createHero(saved = null) {
    return {
      x: saved ? saved.x : 380,
      y: saved ? saved.y : 1040,
      z: 0,
      vz: 0,
      vx: 0,
      vy: 0,
      facing: 1, // 1=右, -1=左
      hp: saved ? saved.hp : 1000,
      maxHp: 1000,
      musou: saved ? saved.musou : 60, // 開局給 60% 方便快速體驗必殺技
      maxMusou: 100,
      musouActiveTimer: 0,
      musouTickTimer: 0,
      jumpsUsed: 0,
      maxJumps: 2, // 支援二段跳
      holdDirTimer: 0,
      sprinting: false,
      guarding: false,
      guardStartTime: 0,
      state: "idle", // idle, run, jump, guard, light, heavy, combo, musou, hurt, ko
      stateTimer: 0,
      attackHitSet: new Set(),
      comboStep: 0, // 0 -> 1(輕) -> 2(輕) -> 3(重=連續技!)
      comboWindow: 0,
      invulnTimer: 0,
      afterimages: []
    };
  }

  function createBoss(saved = null) {
    return {
      x: saved ? saved.x : 2820,
      y: saved ? saved.y : 430,
      z: 0,
      facing: -1,
      hp: saved ? saved.hp : 3500,
      maxHp: 3500,
      active: saved ? saved.active : false,
      phase2: saved ? saved.phase2 : false,
      state: "idle", // idle, charge, light, heavy, special, guard, hurt, ko
      stateTimer: 0,
      aiCooldown: 1.2,
      hitDone: false,
      telegraph: null, // { type, x, y, r, timer, maxTimer }
      flashTimer: 0
    };
  }

  function generatePillars() {
    return [
      { x: 640,  y: 520,  r: 44, h: 150 },
      { x: 960,  y: 300,  r: 44, h: 150 },
      { x: 1420, y: 660,  r: 42, h: 130 },
      { x: 1780, y: 820,  r: 42, h: 130 },
      { x: 2150, y: 1020, r: 46, h: 160 },
      { x: 2540, y: 540,  r: 48, h: 170 },
      { x: 2980, y: 310,  r: 48, h: 170 }
    ];
  }

  function spawnEnemy(typeDef, x, y) {
    state.enemies.push({
      id: Math.random().toString(36).slice(2),
      def: typeDef,
      x: Math.max(90, Math.min(WORLD_W - 90, x)),
      y: Math.max(160, Math.min(WORLD_D - 80, y)),
      z: 0,
      vz: 0,
      vx: 0,
      vy: 0,
      facing: -1,
      hp: typeDef.hp,
      maxHp: typeDef.hp,
      atkCd: 0.9 + Math.random() * 1.1,
      rushTimer: 0,
      rushDirX: 0,
      rushDirY: 0,
      hurtTimer: 0,
      flashTimer: 0,
      dead: false,
      deathTimer: 0
    });
  }

  function populateInitialSquads() {
    state.enemies = [];
    // 各據點配置步兵＋騎兵＋弓兵
    const squadCenters = [
      { x: 760,  y: 960,  count: 7 },
      { x: 820,  y: 420,  count: 8 },
      { x: 1560, y: 740,  count: 9 },
      { x: 2180, y: 1080, count: 8 },
      { x: 2560, y: 520,  count: 6 }
    ];
    squadCenters.forEach((sq) => {
      for (let i = 0; i < sq.count; i++) {
        const def = ENEMY_TYPES[Math.floor(Math.random() * ENEMY_TYPES.length)];
        const ang = (Math.PI * 2 * i) / sq.count + Math.random() * 0.4;
        const dist = 60 + Math.random() * 210;
        spawnEnemy(def, sq.x + Math.cos(ang) * dist, sq.y + Math.sin(ang) * dist * 0.7);
      }
    });
  }

  // ================= 7. 輸入系統（多點觸控＋鍵盤） =================
  const input = {
    joyX: 0,
    joyY: 0,
    joyActive: false,
    keys: new Set(),
    guardHeld: false
  };

  // 獨立追蹤虛擬搖桿的 pointerId，與右側動作鍵互不干擾
  let joyPointerId = null;
  const joyZone = $("joystick-zone");
  const joyKnob = $("joystick-knob");

  function updateJoystickFromPoint(clientX, clientY) {
    const rect = joyZone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    const deadzone = 0.14;
    const nx = dx / maxR;
    const ny = dy / maxR;
    input.joyX = Math.abs(nx) < deadzone ? 0 : nx;
    input.joyY = Math.abs(ny) < deadzone ? 0 : ny;
  }

  function resetJoystick() {
    joyPointerId = null;
    input.joyActive = false;
    input.joyX = 0;
    input.joyY = 0;
    joyKnob.style.transform = "translate(-50%, -50%)";
  }

  joyZone.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    SFX.unlock();
    if (joyPointerId !== null) return;
    joyPointerId = e.pointerId;
    input.joyActive = true;
    try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
    updateJoystickFromPoint(e.clientX, e.clientY);
  }, { passive: false });

  joyZone.addEventListener("pointermove", (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    updateJoystickFromPoint(e.clientX, e.clientY);
  }, { passive: false });

  ["pointerup", "pointercancel", "lostpointercapture"].forEach((evt) => {
    joyZone.addEventListener(evt, (e) => {
      if (e.pointerId === joyPointerId) resetJoystick();
    });
  });

  // 右側多點觸控動作鍵（每個按鈕獨立追蹤自身 pointerId）
  const activeBtnPointers = new Map();
  document.querySelectorAll(".ctrl-btn").forEach((btn) => {
    const action = btn.dataset.action;
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      SFX.unlock();
      activeBtnPointers.set(e.pointerId, { btn, action });
      btn.classList.add("pressed");
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      handleActionDown(action);
    }, { passive: false });

    const release = (e) => {
      const rec = activeBtnPointers.get(e.pointerId);
      if (!rec) return;
      activeBtnPointers.delete(e.pointerId);
      rec.btn.classList.remove("pressed");
      handleActionUp(rec.action);
    };
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
  });

  // 鍵盤操作（電腦測試用）
  window.addEventListener("keydown", (e) => {
    if (!gameRunning) return;
    const k = e.key.toLowerCase();
    if (k === "p" || k === "escape") {
      togglePause();
      return;
    }
    if (gamePaused) return;
    if (!e.repeat) {
      if (k === "j" || k === "z") handleActionDown("light");
      if (k === "k" || k === "x") handleActionDown("heavy");
      if (k === "l" || k === "c") handleActionDown("guard");
      if (k === " ") { e.preventDefault(); handleActionDown("jump"); }
      if (k === "u" || k === "q") handleActionDown("musou");
      if (k === "h") useHealItem();
    }
    input.keys.add(k);
  });

  window.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    input.keys.delete(k);
    if (k === "l" || k === "c") handleActionUp("guard");
  });

  // ================= 8. 主角戰鬥動作（連續技／二段跳／擋格／15秒必殺技） =================
  function handleActionDown(action) {
    if (!gameRunning || gamePaused || !state.hero) return;
    const h = state.hero;
    if (h.state === "ko") return;

    if (action === "jump") {
      if (h.jumpsUsed < h.maxJumps) {
        h.jumpsUsed++;
        h.vz = h.jumpsUsed === 1 ? 600 : 550;
        h.guarding = false;
        if (h.jumpsUsed === 2) {
          SFX.doubleJump();
          spawnRingEffect(h.x, h.y, h.z, "#38e8ff", 72);
          addFloat(h.x, h.y - 40 - h.z, "二段跳！", "#6ef4ff");
        } else {
          SFX.jump();
        }
      }
      return;
    }

    if (action === "guard") {
      input.guardHeld = true;
      h.guarding = true;
      h.guardStartTime = performance.now();
      return;
    }

    if (action === "musou") {
      if (h.musou >= h.maxMusou && h.musouActiveTimer <= 0) {
        activateMusou();
      } else if (h.musouActiveTimer <= 0) {
        addFloat(h.x, h.y - 120, "無雙氣槽未滿！", "#ffbe76");
      }
      return;
    }

    if (action === "light") {
      if (h.state === "light" && h.stateTimer > 0.14) return;
      if (h.state === "heavy" || h.state === "combo") return;
      h.guarding = false;
      h.state = "light";
      h.stateTimer = 0.24;
      h.attackHitSet.clear();
      // 連續技計數：輕(1) -> 輕(2) -> 重(3)
      h.comboStep = h.comboWindow > 0 ? Math.min(2, h.comboStep + 1) : 1;
      h.comboWindow = 0.85;
      SFX.slash();
      spawnSlashArc(h.x + h.facing * 55, h.y, h.z + 55, h.facing, 115, "#42ecff", 0.18);
      updateComboHint();
      return;
    }

    if (action === "heavy") {
      if (h.state === "heavy" || h.state === "combo") return;
      h.guarding = false;
      h.attackHitSet.clear();
      // 檢查是否達成「輕 → 輕 → 重」連續技！
      if (h.comboWindow > 0 && h.comboStep >= 2) {
        h.state = "combo";
        h.stateTimer = 0.44;
        h.comboStep = 0;
        h.comboWindow = 0;
        h.vx = h.facing * 420;
        SFX.combo();
        triggerShake(0.22, 9);
        spawnSlashArc(h.x + h.facing * 85, h.y, h.z + 60, h.facing, 185, "#ffd966", 0.34);
        spawnRingEffect(h.x + h.facing * 70, h.y, 0, "#38e8ff", 160);
        addFloat(h.x, h.y - 150 - h.z, "★ 天晶破軍連斬！", "#ffe066", true);
      } else {
        h.state = "heavy";
        h.stateTimer = 0.36;
        h.comboStep = 0;
        h.comboWindow = 0;
        SFX.heavy();
        triggerShake(0.14, 6);
        spawnSlashArc(h.x + h.facing * 70, h.y, h.z + 55, h.facing, 148, "#ff9f43", 0.26);
      }
      updateComboHint();
    }
  }

  function handleActionUp(action) {
    if (action === "guard") {
      input.guardHeld = false;
      if (state.hero) state.hero.guarding = false;
    }
  }

  function activateMusou() {
    const h = state.hero;
    h.musou = 0;
    h.musouActiveTimer = 15.0; // 約 15 秒專屬必殺技連擊！
    h.musouTickTimer = 0.05;
    h.state = "musou";
    h.stateTimer = 0.5;
    h.invulnTimer = 15.0;
    SFX.musou();
    triggerShake(0.45, 13);
    showBanner("天晶劍訣・光耀眾生！", "15 秒專屬必殺技連擊發動 — 橫掃千軍！", 2.4);
    spawnRingEffect(h.x, h.y, 0, "#38e8ff", 240);
    spawnRingEffect(h.x, h.y, 20, "#ffd966", 190);
  }

  function useHealItem() {
    if (!gameRunning || gamePaused || !state.hero) return;
    const h = state.hero;
    if (state.healItems <= 0 || h.hp >= h.maxHp || h.state === "ko") return;
    state.healItems--;
    const healAmt = 360;
    h.hp = Math.min(h.maxHp, h.hp + healAmt);
    SFX.heal();
    spawnRingEffect(h.x, h.y, 0, "#52f295", 110);
    addFloat(h.x, h.y - 120, `+${healAmt} 體力恢復`, "#6effaa", true);
    updateHUD();
  }

  function updateComboHint() {
    const el = $("combo-hint");
    if (!state.hero) return;
    if (state.hero.musouActiveTimer > 0) {
      el.textContent = "✦ 天晶必殺連擊中！任意移動自動狂斬 ✦";
      el.style.color = "#ffe066";
      return;
    }
    if (state.hero.comboWindow > 0 && state.hero.comboStep === 1) {
      el.textContent = "連技：【輕】→ 輕 → 重";
      el.style.color = "#6ef4ff";
    } else if (state.hero.comboWindow > 0 && state.hero.comboStep >= 2) {
      el.textContent = "連技：輕 → 輕 →【按重攻擊爆發！】";
      el.style.color = "#ffe066";
    } else {
      el.textContent = "連技：輕 → 輕 → 重";
      el.style.color = "#a9efff";
    }
  }

  // ================= 9. 視覺特效與傷害浮字 =================
  function triggerShake(dur, power) {
    state.shakeTimer = Math.max(state.shakeTimer, dur);
    state.shakePower = Math.max(state.shakePower, power);
  }

  function spawnSlashArc(x, y, z, facing, r, color, life = 0.22) {
    state.effects.push({ type: "slash", x, y, z, facing, r, color, life, maxLife: life });
  }

  function spawnRingEffect(x, y, z, color, maxR) {
    state.effects.push({ type: "ring", x, y, z, color, maxR, life: 0.35, maxLife: 0.35 });
  }

  function spawnSparks(x, y, z, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 210;
      state.effects.push({
        type: "spark", x, y, z,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.5,
        vz: 80 + Math.random() * 140,
        color, life: 0.28 + Math.random() * 0.16, maxLife: 0.44
      });
    }
  }

  function addFloat(x, y, text, color = "#fff", big = false) {
    state.floats.push({ x, y, text, color, big, life: 0.85, maxLife: 0.85 });
  }

  function showBanner(title, sub, dur = 2.2) {
    $("banner-title").textContent = title;
    $("banner-sub").textContent = sub;
    $("battle-banner").classList.remove("hidden");
    state.bannerTimer = dur;
  }

  // ================= 10. 傷害判定與無雙連擊 =================
  function registerHit() {
    state.chain++;
    if (state.chain > state.maxChain) state.maxChain = state.chain;
    state.chainTimer = 3.2;
  }

  function damageEnemy(enemy, dmg, knockX, isHeavy = false) {
    if (enemy.dead) return;
    enemy.hp -= dmg;
    enemy.hurtTimer = isHeavy ? 0.34 : 0.18;
    enemy.flashTimer = 0.14;
    enemy.vx = knockX * (isHeavy ? 260 : 140);
    if (isHeavy) enemy.vz = 260;

    registerHit();
    SFX.hit();
    spawnSparks(enemy.x, enemy.y, 65, isHeavy ? "#ffd966" : "#4ef2ff", isHeavy ? 10 : 5);
    addFloat(enemy.x, enemy.y - 105 - enemy.z, `${Math.round(dmg)}`, isHeavy ? "#ffe066" : "#ffffff", isHeavy);

    if (state.hero.musouActiveTimer <= 0) {
      state.hero.musou = Math.min(state.hero.maxMusou, state.hero.musou + (isHeavy ? 4.5 : 2.5));
    }

    if (enemy.hp <= 0) {
      enemy.dead = true;
      enemy.deathTimer = 0.45;
      state.ko++;
      if (state.hero.musouActiveTimer <= 0) {
        state.hero.musou = Math.min(state.hero.maxMusou, state.hero.musou + 4);
      }
      // 偶爾掉落微幅回血
      if (Math.random() < 0.16 && state.hero.hp < state.hero.maxHp) {
        state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 25);
      }
    }
  }

  function damageBoss(dmg, knockX, isHeavy = false) {
    const b = state.boss;
    if (!b || !b.active || b.state === "ko") return;

    let finalDmg = dmg;
    if (b.state === "guard" && !isHeavy) {
      finalDmg = Math.round(dmg * 0.25);
      SFX.guard();
      spawnSparks(b.x - b.facing * 30, b.y, 90, "#ffe066", 7);
      addFloat(b.x, b.y - 170, `擋格 ${finalDmg}`, "#b5d6fa");
    } else {
      if (b.state === "guard" && isHeavy) {
        b.state = "hurt";
        b.stateTimer = 0.45;
        addFloat(b.x, b.y - 195, "破防！", "#ffe066", true);
      }
      b.flashTimer = 0.14;
      SFX.hit();
      spawnSparks(b.x, b.y, 95, isHeavy ? "#ffd966" : "#38e8ff", isHeavy ? 12 : 6);
      addFloat(b.x, b.y - 165, `${Math.round(finalDmg)}`, isHeavy ? "#ffe066" : "#ffffff", isHeavy);
    }

    b.hp = Math.max(0, b.hp - finalDmg);
    registerHit();

    if (state.hero.musouActiveTimer <= 0) {
      state.hero.musou = Math.min(state.hero.maxMusou, state.hero.musou + (isHeavy ? 4 : 2));
    }

    // 50% 血量進入狂怒二階段
    if (!b.phase2 && b.hp <= b.maxHp * 0.5 && b.hp > 0) {
      b.phase2 = true;
      b.state = "special";
      b.stateTimer = 1.1;
      b.aiCooldown = 1.4;
      SFX.bossRoar();
      triggerShake(0.4, 12);
      showBanner("凶閻王・魔性爆發！", "森羅絕域震動！小心重砸衝擊波與援軍！", 2.3);
      $("boss-phase-tag").textContent = "狂怒階段";
      // 召喚援軍
      for (let i = 0; i < 4; i++) {
        const def = ENEMY_TYPES[Math.floor(Math.random() * ENEMY_TYPES.length)];
        spawnEnemy(def, b.x - 240 + Math.random() * 480, b.y + 160 + Math.random() * 140);
      }
    }

    if (b.hp <= 0) {
      b.state = "ko";
      b.stateTimer = 99;
      b.telegraph = null;
      state.bossDefeated = true;
      state.ko++;
      SFX.victory();
      triggerShake(0.5, 14);
      showBanner("凶閻王・撃破！", "森羅絕域重見光明！", 2.4);
      // 清除殘餘雜兵
      state.enemies.forEach((e) => { e.dead = true; e.deathTimer = 0.4; });
      setTimeout(() => showResultModal(true), 1700);
    }
  }

  function damageHero(dmg, srcX) {
    const h = state.hero;
    if (!h || h.state === "ko" || h.invulnTimer > 0) return;

    if (h.guarding) {
      const reduced = Math.max(4, Math.round(dmg * 0.18));
      h.hp = Math.max(1, h.hp - reduced);
      h.musou = Math.min(h.maxMusou, h.musou + 5);
      SFX.guard();
      spawnSparks(h.x + h.facing * 26, h.y, 75 + h.z, "#6ef4ff", 9);
      addFloat(h.x, h.y - 125 - h.z, `擋格 -${reduced}`, "#78e8ff");
      return;
    }

    h.hp = Math.max(0, h.hp - dmg);
    h.invulnTimer = 0.45;
    h.state = "hurt";
    h.stateTimer = 0.24;
    h.vx = (h.x < srcX ? -1 : 1) * 180;
    state.chain = 0;
    SFX.hit();
    triggerShake(0.16, 7);
    spawnSparks(h.x, h.y, 70 + h.z, "#ff4d4d", 8);
    addFloat(h.x, h.y - 125 - h.z, `-${Math.round(dmg)}`, "#ff5e5e", true);

    if (h.hp <= 0) {
      h.state = "ko";
      h.stateTimer = 99;
      setTimeout(() => showResultModal(false), 1200);
    }
  }

  // ================= 11. 主更新迴圈 (Fixed-safe dt) =================
  function update(dt) {
    state.elapsed += dt;

    if (state.bannerTimer > 0) {
      state.bannerTimer -= dt;
      if (state.bannerTimer <= 0) $("battle-banner").classList.add("hidden");
    }
    if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    if (state.chainTimer > 0) {
      state.chainTimer -= dt;
      if (state.chainTimer <= 0) state.chain = 0;
    }

    updateHero(dt);
    updateEnemies(dt);
    updateBoss(dt);
    updateProjectiles(dt);
    updateEffects(dt);
    updateCamera(dt);
    updateHUD();
  }

  function updateHero(dt) {
    const h = state.hero;
    if (!h) return;

    if (h.invulnTimer > 0 && h.musouActiveTimer <= 0) h.invulnTimer = Math.max(0, h.invulnTimer - dt);
    if (h.comboWindow > 0) {
      h.comboWindow -= dt;
      if (h.comboWindow <= 0) { h.comboStep = 0; updateComboHint(); }
    }

    // 15 秒專屬必殺技連擊系統
    if (h.musouActiveTimer > 0) {
      h.musouActiveTimer = Math.max(0, h.musouActiveTimer - dt);
      h.invulnTimer = Math.max(h.invulnTimer, 0.2);
      h.musouTickTimer -= dt;
      if (h.musouTickTimer <= 0) {
        h.musouTickTimer = 0.22; // 每 0.22 秒自動發動一次大範圍天晶劍氣連擊
        const sweepDir = Math.random() < 0.5 ? 1 : -1;
        spawnSlashArc(h.x + sweepDir * 40, h.y, 65 + h.z, sweepDir, 185, Math.random() < 0.5 ? "#38e8ff" : "#ffe066", 0.2);
        SFX.slash();
        // 自動橫掃周圍所有妖兵與 Boss
        state.enemies.forEach((e) => {
          if (e.dead) return;
          const dx = e.x - h.x, dy = (e.y - h.y) * 1.35;
          if (Math.hypot(dx, dy) < 235) {
            damageEnemy(e, 46, dx >= 0 ? 1 : -1, false);
          }
        });
        if (state.boss && state.boss.active && state.boss.state !== "ko") {
          const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.35;
          if (Math.hypot(dx, dy) < 255) {
            damageBoss(58, dx >= 0 ? 1 : -1, true);
          }
        }
      }
      if (h.musouActiveTimer <= 0) {
        updateComboHint();
      }
    }

    if (h.state === "ko") return;

    // 整合搖桿與鍵盤移動向量
    let mx = input.joyX;
    let my = input.joyY;
    if (input.keys.has("a") || input.keys.has("arrowleft"))  mx -= 1;
    if (input.keys.has("d") || input.keys.has("arrowright")) mx += 1;
    if (input.keys.has("w") || input.keys.has("arrowup"))    my -= 1;
    if (input.keys.has("s") || input.keys.has("arrowdown"))  my += 1;
    const mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; }

    // 持續按住方向 > 0.6s 觸發高速衝刺
    if (mag > 0.35 && !h.guarding && (h.state === "idle" || h.state === "run" || h.z > 0)) {
      h.holdDirTimer += dt;
      if (h.holdDirTimer > 0.6) h.sprinting = true;
    } else {
      h.holdDirTimer = 0;
      h.sprinting = false;
    }

    // 狀態計時器
    if (h.stateTimer > 0) {
      h.stateTimer -= dt;
      if (h.state === "light" || h.state === "heavy" || h.state === "combo") {
        checkHeroAttackHits();
      }
      if (h.stateTimer <= 0) {
        h.state = "idle";
      }
    }

    // 移動速度
    const baseSpeed = h.musouActiveTimer > 0 ? 360 : (h.sprinting ? 410 : 255);
    const canMove = (h.state === "idle" || h.state === "run" || h.state === "musou" || h.z > 0);
    if (canMove && !h.guarding) {
      h.vx = mx * baseSpeed;
      h.vy = my * (baseSpeed * 0.72);
      if (Math.abs(mx) > 0.1) h.facing = mx > 0 ? 1 : -1;
      if (h.state === "idle" || h.state === "run") {
        h.state = mag > 0.15 ? "run" : "idle";
      }
    } else {
      h.vx *= 0.84;
      h.vy *= 0.84;
    }

    if (h.guarding && h.stateTimer <= 0) {
      h.state = "guard";
    }

    // 套用位移與邊界限制
    h.x = Math.max(70, Math.min(WORLD_W - 70, h.x + h.vx * dt));
    h.y = Math.max(150, Math.min(WORLD_D - 65, h.y + h.vy * dt));

    // 跳躍重力物理
    if (h.z > 0 || h.vz > 0) {
      h.z += h.vz * dt;
      h.vz -= 1550 * dt;
      if (h.z <= 0) {
        h.z = 0;
        h.vz = 0;
        h.jumpsUsed = 0;
      }
    }

    // 高速移動殘影
    if ((h.sprinting || h.musouActiveTimer > 0) && mag > 0.3) {
      if (Math.random() < 0.45) {
        h.afterimages.push({ x: h.x, y: h.y, z: h.z, facing: h.facing, life: 0.22 });
      }
    }
    h.afterimages.forEach((a) => { a.life -= dt; });
    h.afterimages = h.afterimages.filter((a) => a.life > 0);

    // 檢查目前所在據點 & 是否觸發 Boss 戰
    let curZone = "森羅遺跡";
    ZONES.forEach((z) => {
      if (Math.hypot(h.x - z.x, h.y - z.y) < z.r) {
        curZone = z.name;
        if (!state.visitedZones.has(z.id)) {
          state.visitedZones.add(z.id);
          if (!z.isBoss) {
            showBanner(`抵達據點：${z.name}`, "消滅四面八方湧來的妖軍守衛！", 1.8);
          }
        }
        if (z.isBoss && !state.bossTriggered) {
          triggerBossFight();
        }
      }
    });
    $("zone-name").textContent = curZone;
  }

  function checkHeroAttackHits() {
    const h = state.hero;
    const isCombo = h.state === "combo";
    const isHeavy = h.state === "heavy" || isCombo;
    const rangeX = isCombo ? 215 : (isHeavy ? 170 : 140);
    const rangeY = isCombo ? 120 : 88;
    const dmg = isCombo ? 145 : (isHeavy ? 88 : 42);

    state.enemies.forEach((e) => {
      if (e.dead || h.attackHitSet.has(e.id)) return;
      const dx = (e.x - h.x) * h.facing;
      const dy = Math.abs(e.y - h.y);
      if (dx > -45 && dx < rangeX && dy < rangeY) {
        h.attackHitSet.add(e.id);
        damageEnemy(e, dmg, h.facing, isHeavy);
      }
    });

    const b = state.boss;
    if (b && b.active && b.state !== "ko" && !h.attackHitSet.has("BOSS")) {
      const dx = (b.x - h.x) * h.facing;
      const dy = Math.abs(b.y - h.y);
      if (dx > -55 && dx < rangeX + 30 && dy < rangeY + 25) {
        h.attackHitSet.add("BOSS");
        damageBoss(dmg, h.facing, isHeavy);
      }
    }
  }

  function triggerBossFight() {
    state.bossTriggered = true;
    state.boss.active = true;
    $("boss-hud").classList.remove("hidden");
    $("mission-text").textContent = "最終目標：擊倒森羅王座領主「凶閻王」！";
    SFX.bossRoar();
    triggerShake(0.45, 11);
    showBanner("領主降臨：凶閻王", "天魔星使坐鎮森羅王座，以天晶神威斬妖除魔！", 2.6);
  }

  // ================= 12. 敵軍 AI（步兵／騎兵／弓兵） =================
  function updateEnemies(dt) {
    const h = state.hero;
    if (!h) return;

    // 持續從四面八方補充巡邏妖軍（維持無雙割草爽感，上限 28 隻確保流暢 60fps）
    if (!state.bossDefeated) {
      state.spawnTimer -= dt;
      const aliveCount = state.enemies.filter((e) => !e.dead).length;
      if (state.spawnTimer <= 0 && aliveCount < 22) {
        state.spawnTimer = 3.2;
        const ang = Math.random() * Math.PI * 2;
        const dist = 520 + Math.random() * 240;
        const def = ENEMY_TYPES[Math.floor(Math.random() * ENEMY_TYPES.length)];
        spawnEnemy(def, h.x + Math.cos(ang) * dist, h.y + Math.sin(ang) * dist * 0.65);
      }
    }

    state.enemies.forEach((e) => {
      if (e.dead) {
        e.deathTimer -= dt;
        e.x += e.vx * dt;
        e.vx *= 0.9;
        if (e.z > 0 || e.vz > 0) {
          e.z = Math.max(0, e.z + e.vz * dt);
          e.vz -= 1300 * dt;
        }
        return;
      }

      if (e.flashTimer > 0) e.flashTimer -= dt;
      if (e.z > 0 || e.vz > 0) {
        e.z += e.vz * dt;
        e.vz -= 1300 * dt;
        if (e.z <= 0) { e.z = 0; e.vz = 0; }
      }

      if (e.hurtTimer > 0) {
        e.hurtTimer -= dt;
        e.x = Math.max(70, Math.min(WORLD_W - 70, e.x + e.vx * dt));
        e.vx *= 0.85;
        return;
      }

      const dx = h.x - e.x;
      const dy = h.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 820) return; // 太遠的雜兵暫時待機省效能

      e.facing = dx >= 0 ? 1 : -1;
      e.atkCd -= dt;

      // 騎兵型（虎妖／鷹妖）高速衝鋒
      if (e.rushTimer > 0) {
        e.rushTimer -= dt;
        e.x = Math.max(70, Math.min(WORLD_W - 70, e.x + e.rushDirX * e.def.speed * 1.95 * dt));
        e.y = Math.max(150, Math.min(WORLD_D - 65, e.y + e.rushDirY * e.def.speed * 1.3 * dt));
        if (Math.hypot(h.x - e.x, h.y - e.y) < 75 && h.z < 55) {
          damageHero(e.def.dmg, e.x);
          e.rushTimer = 0;
          e.atkCd = 1.8;
        }
        return;
      }

      if (e.def.isRanged) {
        // 弓兵／遠程妖兵：保持中距離射擊
        if (dist > e.def.range) {
          e.x += (dx / dist) * e.def.speed * dt;
          e.y += (dy / dist) * e.def.speed * 0.72 * dt;
        } else if (dist < 210) {
          e.x -= (dx / dist) * e.def.speed * 0.75 * dt;
          e.y -= (dy / dist) * e.def.speed * 0.55 * dt;
        }
        if (e.atkCd <= 0 && dist < e.def.range + 60) {
          e.atkCd = 2.0 + Math.random() * 0.8;
          const spd = 340;
          state.projectiles.push({
            x: e.x + e.facing * 30,
            y: e.y,
            z: 62,
            vx: (dx / dist) * spd,
            vy: (dy / dist) * spd,
            dmg: e.def.dmg,
            color: e.def.projColor || "#ff5e5e",
            life: 2.0
          });
        }
      } else {
        // 步兵與騎兵：包夾推進
        if (dist > e.def.range * 0.82) {
          e.x += (dx / dist) * e.def.speed * dt;
          e.y += (dy / dist) * e.def.speed * 0.75 * dt;
        }
        if (e.def.isRush && dist < 340 && dist > 130 && e.atkCd <= 0) {
          e.rushTimer = 0.55;
          e.rushDirX = dx / dist;
          e.rushDirY = dy / dist;
          e.atkCd = 2.4;
          spawnRingEffect(e.x, e.y, 0, "#ff9f43", 70);
        } else if (dist <= e.def.range && e.atkCd <= 0 && h.z < 65) {
          e.atkCd = 1.35 + Math.random() * 0.5;
          damageHero(e.def.dmg, e.x);
          spawnSlashArc(e.x + e.facing * 40, e.y, 55, e.facing, 70, e.def.color, 0.16);
        }
      }

      e.x = Math.max(70, Math.min(WORLD_W - 70, e.x));
      e.y = Math.max(150, Math.min(WORLD_D - 65, e.y));
    });

    state.enemies = state.enemies.filter((e) => !e.dead || e.deathTimer > 0);
  }

  // ================= 13. Boss 凶閻王 AI（狼牙棒地面戰） =================
  function updateBoss(dt) {
    const b = state.boss;
    const h = state.hero;
    if (!b || !b.active || b.state === "ko") return;

    if (b.flashTimer > 0) b.flashTimer -= dt;
    const dx = h.x - b.x;
    const dy = h.y - b.y;
    const dist = Math.hypot(dx, dy);

    // 處理紅圈重擊預警
    if (b.telegraph) {
      b.telegraph.timer -= dt;
      if (b.telegraph.timer <= 0) {
        const tg = b.telegraph;
        b.telegraph = null;
        SFX.heavy();
        triggerShake(0.32, 11);
        spawnRingEffect(tg.x, tg.y, 0, "#ff3b3b", tg.r);
        if (Math.hypot(h.x - tg.x, h.y - tg.y) < tg.r && h.z < 75) {
          damageHero(b.phase2 ? 115 : 85, b.x);
        }
      }
    }

    if (b.stateTimer > 0) {
      b.stateTimer -= dt;
      if (b.state === "charge") {
        b.x = Math.max(120, Math.min(WORLD_W - 120, b.x + b.facing * (b.phase2 ? 360 : 290) * dt));
        if (!b.hitDone && Math.hypot(h.x - b.x, h.y - b.y) < 110 && h.z < 65) {
          b.hitDone = true;
          damageHero(70, b.x);
        }
      } else if (b.state === "light" && !b.hitDone && b.stateTimer < 0.25) {
        b.hitDone = true;
        spawnSlashArc(b.x + b.facing * 80, b.y, 75, b.facing, 150, "#ff4d4d", 0.24);
        if (dist < 165 && h.z < 70) damageHero(62, b.x);
      }
      if (b.stateTimer <= 0) b.state = "idle";
      return;
    }

    b.facing = dx >= 0 ? 1 : -1;
    b.aiCooldown -= dt;

    // 追蹤主角
    if (dist > 145) {
      const spd = b.phase2 ? 175 : 140;
      b.x += (dx / dist) * spd * dt;
      b.y += (dy / dist) * spd * 0.72 * dt;
    }

    if (b.aiCooldown <= 0) {
      const roll = Math.random();
      b.hitDone = false;
      if (dist > 240 && roll < 0.48) {
        // 狼牙棒地面突進
        b.state = "charge";
        b.stateTimer = 0.65;
        b.aiCooldown = b.phase2 ? 1.15 : 1.55;
      } else if (roll < 0.72) {
        // 泰山壓頂重砸（紅圈警告，可用跳躍／二段跳閃避！）
        b.state = "heavy";
        b.stateTimer = 0.95;
        b.aiCooldown = b.phase2 ? 1.3 : 1.7;
        b.telegraph = { x: h.x, y: h.y, r: 165, timer: 0.75, maxTimer: 0.75 };
      } else if (roll < 0.88) {
        // 狼牙棒橫掃輕擊
        b.state = "light";
        b.stateTimer = 0.45;
        b.aiCooldown = 1.05;
      } else {
        // 領主防禦架勢（可用重攻擊／連續技破防）
        b.state = "guard";
        b.stateTimer = 0.95;
        b.aiCooldown = 1.2;
      }
    }
  }

  // ================= 14. 投射物與特效更新 =================
  function updateProjectiles(dt) {
    const h = state.hero;
    state.projectiles.forEach((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (h && h.state !== "ko" && Math.hypot(p.x - h.x, p.y - h.y) < 42 && h.z < 75) {
        p.life = 0;
        damageHero(p.dmg, p.x);
      }
    });
    state.projectiles = state.projectiles.filter((p) => p.life > 0);
  }

  function updateEffects(dt) {
    state.effects.forEach((ef) => {
      ef.life -= dt;
      if (ef.type === "spark") {
        ef.x += ef.vx * dt;
        ef.y += ef.vy * dt;
        ef.z = Math.max(0, ef.z + ef.vz * dt);
        ef.vz -= 620 * dt;
      }
    });
    state.effects = state.effects.filter((ef) => ef.life > 0);

    state.floats.forEach((fl) => {
      fl.life -= dt;
      fl.y -= 44 * dt;
    });
    state.floats = state.floats.filter((fl) => fl.life > 0);
  }

  function updateCamera(dt) {
    const h = state.hero;
    if (!h) return;
    const vw = canvas.width;
    const vh = canvas.height;
    const targetX = h.x - vw * 0.5;
    const targetY = h.y * 0.62 - vh * 0.46;
    state.camera.x += (targetX - state.camera.x) * Math.min(1, dt * 7);
    state.camera.y += (targetY - state.camera.y) * Math.min(1, dt * 7);
    state.camera.x = Math.max(0, Math.min(WORLD_W - vw, state.camera.x));
    state.camera.y = Math.max(-140, Math.min(WORLD_D * 0.62 - vh + 140, state.camera.y));
  }

  // ================= 15. 45度斜視角繪製引擎 =================
  function worldToScreen(wx, wy, wz = 0) {
    // 45度斜視角投影：Y軸壓縮 0.62，並依深度微調縮放比例
    const depthRatio = Math.max(0, Math.min(1, wy / WORLD_D));
    const scale = 0.78 + depthRatio * 0.34;
    const sx = wx - state.camera.x;
    const sy = wy * 0.62 - state.camera.y - wz;
    return { sx, sy, scale };
  }

  function render() {
    const vw = canvas.width;
    const vh = canvas.height;
    ctx.clearRect(0, 0, vw, vh);

    ctx.save();
    if (state.shakeTimer > 0) {
      const sp = state.shakePower * (state.shakeTimer / 0.35);
      ctx.translate((Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp);
    }

    // 1. 遠景視差：純淨版森羅絕域場景圖
    if (IMG.bg_senluo && IMG.bg_senluo.complete) {
      const bgScale = Math.max((vw + 420) / IMG.bg_senluo.width, (vh * 0.68) / IMG.bg_senluo.height);
      const bw = IMG.bg_senluo.width * bgScale;
      const bh = IMG.bg_senluo.height * bgScale;
      const parallaxX = -(state.camera.x / WORLD_W) * (bw - vw);
      ctx.drawImage(IMG.bg_senluo, parallaxX, -20, bw, bh);
    } else {
      ctx.fillStyle = "#0e1a22";
      ctx.fillRect(0, 0, vw, vh);
    }

    // 2. 45度斜視角遺跡石板地面與森羅幽冥水道
    drawBattlefieldFloor(vw, vh);

    // 3. 繪製 Boss 紅圈警告
    if (state.boss && state.boss.telegraph) {
      const tg = state.boss.telegraph;
      const p = worldToScreen(tg.x, tg.y, 0);
      const prog = 1 - tg.timer / tg.maxTimer;
      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.scale(1, 0.56);
      ctx.beginPath();
      ctx.arc(0, 0, tg.r * p.scale, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 45, 45, ${0.18 + prog * 0.28})`;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ff5252";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, tg.r * p.scale * prog, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffe066";
      ctx.stroke();
      ctx.restore();
    }

    // 4. 依深度 Y-Sorting 繪製所有角色、妖兵、Boss、石柱
    const drawList = [];

    state.pillars.forEach((pl) => {
      drawList.push({ y: pl.y, fn: () => drawPillar(pl) });
    });

    state.enemies.forEach((e) => {
      drawList.push({ y: e.y, fn: () => drawEnemy(e) });
    });

    if (state.boss) {
      drawList.push({ y: state.boss.y, fn: () => drawBoss(state.boss) });
    }

    if (state.hero) {
      drawList.push({ y: state.hero.y, fn: () => drawHero(state.hero) });
    }

    drawList.sort((a, b) => a.y - b.y);
    drawList.forEach((item) => item.fn());

    // 5. 投射物、斬擊特效與浮字
    drawProjectiles();
    drawEffects();
    drawFloats();

    // 6. 螢幕邊緣方向指標（指引前往森羅王座 Boss 方向）
    drawBossDirectionArrow(vw, vh);

    ctx.restore();

    // 7. 繪製右上角圓形小地圖
    drawMinimap();
  }

  function drawBattlefieldFloor(vw, vh) {
    const topEdge = worldToScreen(0, 120, 0).sy;
    const grad = ctx.createLinearGradient(0, topEdge - 40, 0, vh);
    grad.addColorStop(0, "rgba(13, 28, 34, 0.0)");
    grad.addColorStop(0.14, "rgba(18, 36, 40, 0.88)");
    grad.addColorStop(0.55, "rgba(22, 38, 42, 0.96)");
    grad.addColorStop(1, "rgba(12, 22, 26, 0.99)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, topEdge - 40, vw, vh - topEdge + 60);

    // 45度透視石磚網格線
    ctx.save();
    ctx.strokeStyle = "rgba(86, 178, 165, 0.14)";
    ctx.lineWidth = 1.2;
    const tileStep = 140;
    const startX = Math.floor(state.camera.x / tileStep) * tileStep;
    for (let wx = startX; wx <= state.camera.x + vw + tileStep; wx += tileStep) {
      const p1 = worldToScreen(wx, 140, 0);
      const p2 = worldToScreen(wx, WORLD_D, 0);
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.stroke();
    }
    for (let wy = 160; wy <= WORLD_D; wy += 120) {
      const p1 = worldToScreen(0, wy, 0);
      const p2 = worldToScreen(WORLD_W, wy, 0);
      ctx.beginPath();
      ctx.moveTo(Math.max(0, p1.sx), p1.sy);
      ctx.lineTo(Math.min(vw, p2.sx), p2.sy);
      ctx.stroke();
    }

    // 繪製 5 大據點法陣地標
    ZONES.forEach((z) => {
      const p = worldToScreen(z.x, z.y, 0);
      if (p.sx < -400 || p.sx > vw + 400) return;
      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.scale(1, 0.52);
      ctx.beginPath();
      ctx.arc(0, 0, z.r * 0.45 * p.scale, 0, Math.PI * 2);
      ctx.strokeStyle = z.isBoss ? "rgba(255, 66, 66, 0.45)" : "rgba(72, 226, 200, 0.25)";
      ctx.lineWidth = z.isBoss ? 4 : 2;
      ctx.stroke();
      ctx.restore();

      ctx.font = "bold 13px sans-serif";
      ctx.fillStyle = z.isBoss ? "#ff8585" : "rgba(186, 240, 232, 0.72)";
      ctx.textAlign = "center";
      ctx.fillText(`【${z.name}】`, p.sx, p.sy + 18);
    });
    ctx.restore();
  }

  function drawPillar(pl) {
    const p = worldToScreen(pl.x, pl.y, 0);
    if (p.sx < -120 || p.sx > canvas.width + 120) return;
    const w = pl.r * 1.4 * p.scale;
    const h = pl.h * p.scale;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.42)";
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, w * 0.72, w * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    const g = ctx.createLinearGradient(p.sx - w / 2, p.sy - h, p.sx + w / 2, p.sy);
    g.addColorStop(0, "#415658");
    g.addColorStop(0.5, "#283a3e");
    g.addColorStop(1, "#152024");
    ctx.fillStyle = g;
    ctx.fillRect(p.sx - w / 2, p.sy - h, w, h);
    ctx.strokeStyle = "rgba(110, 220, 195, 0.28)";
    ctx.strokeRect(p.sx - w / 2, p.sy - h, w, h);
    ctx.restore();
  }

  function drawHero(h) {
    // 殘影
    h.afterimages.forEach((a) => {
      const ap = worldToScreen(a.x, a.y, a.z);
      const im = IMG.hero_run;
      if (!im || !im.complete) return;
      ctx.save();
      ctx.globalAlpha = a.life * 1.4;
      ctx.translate(ap.sx, ap.sy);
      ctx.scale(a.facing * ap.scale, ap.scale);
      const dh = 165, dw = (im.width / im.height) * dh;
      ctx.filter = "hue-rotate(150deg) brightness(1.4)";
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
      ctx.restore();
    });

    const p = worldToScreen(h.x, h.y, h.z);
    const groundP = worldToScreen(h.x, h.y, 0);

    // 地面陰影
    ctx.save();
    const shadowScale = Math.max(0.45, 1 - h.z / 320);
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.beginPath();
    ctx.ellipse(groundP.sx, groundP.sy, 46 * groundP.scale * shadowScale, 18 * groundP.scale * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 15 秒必殺技靈氣光環
    if (h.musouActiveTimer > 0) {
      const t = performance.now() * 0.008;
      ctx.save();
      ctx.translate(groundP.sx, groundP.sy);
      ctx.scale(1, 0.48);
      ctx.strokeStyle = "#38e8ff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, (82 + Math.sin(t * 2) * 8) * groundP.scale, 0, Math.PI * 2);
      ctx.stroke();
      // 環繞飛劍氣球
      for (let i = 0; i < 4; i++) {
        const ang = t + (Math.PI * 2 * i) / 4;
        ctx.fillStyle = i % 2 === 0 ? "#6ef4ff" : "#ffe066";
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 95 * groundP.scale, Math.sin(ang) * 95 * groundP.scale, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 選擇對應動作圖片
    let imgKey = "hero_idle";
    if (h.state === "ko") imgKey = "hero_ko";
    else if (h.state === "hurt") imgKey = "hero_hurt";
    else if (h.state === "musou") imgKey = "hero_musou";
    else if (h.state === "combo") imgKey = "hero_combo";
    else if (h.state === "heavy") imgKey = "hero_heavy";
    else if (h.state === "light") imgKey = "hero_light";
    else if (h.guarding || h.state === "guard") imgKey = "hero_guard";
    else if (h.z > 8) imgKey = "hero_jump";
    else if (h.state === "run") imgKey = "hero_run";

    const im = IMG[imgKey] || IMG.hero_idle;
    if (im && im.complete) {
      const bob = (h.state === "run" && h.z === 0) ? Math.abs(Math.sin(performance.now() * 0.016)) * 8 : 0;
      ctx.translate(p.sx, p.sy - bob);
      ctx.scale(h.facing * p.scale, p.scale);
      const dh = imgKey === "hero_ko" ? 95 : 172;
      const dw = (im.width / im.height) * dh;
      if (h.musouActiveTimer > 0) {
        ctx.shadowColor = "#38e8ff";
        ctx.shadowBlur = 18;
      }
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
    }
    ctx.restore();
  }

  function drawEnemy(e) {
    const p = worldToScreen(e.x, e.y, e.z);
    if (p.sx < -140 || p.sx > canvas.width + 140) return;
    const gp = worldToScreen(e.x, e.y, 0);

    ctx.save();
    if (e.dead) ctx.globalAlpha = Math.max(0, e.deathTimer / 0.45);

    // 地面影
    ctx.fillStyle = "rgba(0,0,0,0.44)";
    ctx.beginPath();
    ctx.ellipse(gp.sx, gp.sy, 38 * gp.scale, 14 * gp.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 繪製妖兵圖片
    const im = IMG[e.def.img];
    if (im && im.complete) {
      const bob = !e.dead ? Math.abs(Math.sin(performance.now() * 0.011 + e.x)) * 5 : 0;
      ctx.save();
      ctx.translate(p.sx, p.sy - bob);
      ctx.scale(e.facing * p.scale, p.scale);
      if (e.flashTimer > 0) ctx.filter = "brightness(2.2)";
      const dh = e.def.h;
      const dw = (im.width / im.height) * dh;
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
      ctx.restore();
    }

    // 頭頂迷你紅血條與兵種標示（仿參考圖無雙群戰感）
    if (!e.dead) {
      const bw = 54 * p.scale;
      const bh = 5;
      const bx = p.sx - bw / 2;
      const by = p.sy - e.def.h * p.scale - 14;
      ctx.fillStyle = "rgba(0,0,0,0.72)";
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = "#e83434";
      ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), bh);
      ctx.font = "bold 10px sans-serif";
      ctx.fillStyle = "#f7d996";
      ctx.textAlign = "center";
      ctx.fillText(`${e.def.name}`, p.sx, by - 4);
    }
    ctx.restore();
  }

  function drawBoss(b) {
    const p = worldToScreen(b.x, b.y, b.z);
    if (p.sx < -260 || p.sx > canvas.width + 260) return;

    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.58)";
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, 72 * p.scale, 26 * p.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    const mapKey = {
      idle: "boss_idle", charge: "boss_charge", light: "boss_light",
      heavy: "boss_heavy", special: "boss_special", guard: "boss_guard",
      hurt: "boss_hurt", ko: "boss_ko"
    };
    const im = IMG[mapKey[b.state] || "boss_idle"];
    if (im && im.complete) {
      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.scale(b.facing * p.scale, p.scale);
      if (b.flashTimer > 0) ctx.filter = "brightness(2.0)";
      if (b.phase2 && b.state !== "ko") {
        ctx.shadowColor = "#ff2e2e";
        ctx.shadowBlur = 22;
      }
      const dh = b.state === "ko" ? 112 : 228;
      const dw = (im.width / im.height) * dh;
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawProjectiles() {
    state.projectiles.forEach((pr) => {
      const p = worldToScreen(pr.x, pr.y, pr.z);
      ctx.save();
      ctx.fillStyle = pr.color;
      ctx.shadowColor = pr.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 8 * p.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 3.5 * p.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawEffects() {
    state.effects.forEach((ef) => {
      const ratio = Math.max(0, ef.life / ef.maxLife);
      const p = worldToScreen(ef.x, ef.y, ef.z);
      ctx.save();
      ctx.globalAlpha = ratio;
      if (ef.type === "slash") {
        ctx.translate(p.sx, p.sy);
        ctx.scale(ef.facing * p.scale, p.scale * 0.65);
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 14 * ratio;
        ctx.shadowColor = ef.color;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(0, 0, ef.r, -Math.PI * 0.62, Math.PI * 0.45);
        ctx.stroke();
      } else if (ef.type === "ring") {
        const curR = ef.maxR * (1 - ratio * 0.7) * p.scale;
        ctx.translate(p.sx, p.sy);
        ctx.scale(1, 0.5);
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 6 * ratio;
        ctx.beginPath();
        ctx.arc(0, 0, curR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (ef.type === "spark") {
        ctx.fillStyle = ef.color;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, 4 * ratio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function drawFloats() {
    state.floats.forEach((fl) => {
      const p = worldToScreen(fl.x, fl.y, 0);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fl.life / fl.maxLife);
      ctx.font = fl.big ? "900 22px sans-serif" : "800 15px sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#000";
      ctx.strokeText(fl.text, p.sx, p.sy);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, p.sx, p.sy);
      ctx.restore();
    });
  }

  function drawBossDirectionArrow(vw, vh) {
    if (!state.hero || !state.boss || state.bossDefeated) return;
    const bp = worldToScreen(state.boss.x, state.boss.y, 90);
    if (bp.sx > 60 && bp.sx < vw - 60 && bp.sy > 60 && bp.sy < vh - 60) return;
    const ang = Math.atan2(bp.sy - vh / 2, bp.sx - vw / 2);
    const rx = vw / 2 + Math.cos(ang) * Math.min(vw * 0.38, 280);
    const ry = vh / 2 + Math.sin(ang) * Math.min(vh * 0.32, 130);
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(ang);
    ctx.fillStyle = "#ff5252";
    ctx.strokeStyle = "#ffe066";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawMinimap() {
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    miniCtx.clearRect(0, 0, mw, mh);

    miniCtx.fillStyle = "#0a1721";
    miniCtx.fillRect(0, 0, mw, mh);

    // 據點圓圈
    ZONES.forEach((z) => {
      const mx = (z.x / WORLD_W) * mw;
      const my = (z.y / WORLD_D) * mh;
      miniCtx.fillStyle = z.isBoss ? "rgba(255, 58, 58, 0.38)" : "rgba(56, 232, 255, 0.16)";
      miniCtx.beginPath();
      miniCtx.arc(mx, my, z.isBoss ? 14 : 10, 0, Math.PI * 2);
      miniCtx.fill();
    });

    // 妖兵紅點
    miniCtx.fillStyle = "#ff5e5e";
    state.enemies.forEach((e) => {
      if (e.dead) return;
      miniCtx.fillRect((e.x / WORLD_W) * mw - 1.5, (e.y / WORLD_D) * mh - 1.5, 3, 3);
    });

    // Boss 金紅大點
    if (state.boss && !state.bossDefeated) {
      const bx = (state.boss.x / WORLD_W) * mw;
      const by = (state.boss.y / WORLD_D) * mh;
      miniCtx.fillStyle = "#ff2e2e";
      miniCtx.strokeStyle = "#ffe066";
      miniCtx.lineWidth = 2;
      miniCtx.beginPath();
      miniCtx.arc(bx, by, 5.5, 0, Math.PI * 2);
      miniCtx.fill();
      miniCtx.stroke();
    }

    // 主角青色亮點
    if (state.hero) {
      const hx = (state.hero.x / WORLD_W) * mw;
      const hy = (state.hero.y / WORLD_D) * mh;
      miniCtx.fillStyle = "#38e8ff";
      miniCtx.strokeStyle = "#ffffff";
      miniCtx.lineWidth = 1.5;
      miniCtx.beginPath();
      miniCtx.arc(hx, hy, 4.5, 0, Math.PI * 2);
      miniCtx.fill();
      miniCtx.stroke();
    }
  }

  // ================= 16. HUD 更新 =================
  function updateHUD() {
    const h = state.hero;
    if (!h) return;
    $("hero-hp-fill").style.width = `${(h.hp / h.maxHp) * 100}%`;
    $("hero-hp-text").textContent = `${Math.ceil(h.hp)} / ${h.maxHp}`;

    const musouPct = h.musouActiveTimer > 0
      ? (h.musouActiveTimer / 15.0) * 100
      : (h.musou / h.maxMusou) * 100;
    $("hero-musou-fill").style.width = `${musouPct}%`;
    $("hero-musou-text").textContent = h.musouActiveTimer > 0
      ? `天晶必殺 ${h.musouActiveTimer.toFixed(1)}s`
      : `無雙 ${Math.floor(musouPct)}%`;

    $("sprint-badge").classList.toggle("hidden", !h.sprinting);
    const mBadge = $("musou-timer-badge");
    if (h.musouActiveTimer > 0) {
      mBadge.classList.remove("hidden");
      mBadge.textContent = `✦ 無雙 ${h.musouActiveTimer.toFixed(1)}s`;
    } else {
      mBadge.classList.add("hidden");
    }

    const musouReady = h.musou >= h.maxMusou && h.musouActiveTimer <= 0;
    $("btn-musou").classList.toggle("ready", musouReady);
    $("musou-ready-ring").classList.toggle("hidden", !musouReady);

    $("chain-num").textContent = state.chain;
    $("ko-num").textContent = state.ko;
    $("heal-count").textContent = `×${state.healItems}`;

    if (state.boss && state.boss.active) {
      $("boss-hp-fill").style.width = `${(state.boss.hp / state.boss.maxHp) * 100}%`;
      $("boss-hp-text").textContent = `${Math.ceil(state.boss.hp)} / ${state.boss.maxHp}`;
    }
  }

  // ================= 17. 暫停、儲存進度與讀取進度 =================
  function saveProgress() {
    if (!state.hero || !state.boss) return;
    const payload = {
      savedAt: new Date().toLocaleString("zh-HK"),
      elapsed: state.elapsed,
      ko: state.ko,
      maxChain: state.maxChain,
      healItems: state.healItems,
      bossTriggered: state.bossTriggered,
      visitedZones: Array.from(state.visitedZones),
      hero: {
        x: state.hero.x,
        y: state.hero.y,
        hp: state.hero.hp,
        musou: state.hero.musou
      },
      boss: {
        x: state.boss.x,
        y: state.boss.y,
        hp: state.boss.hp,
        active: state.boss.active,
        phase2: state.boss.phase2
      }
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    const toast = $("save-toast");
    toast.classList.remove("hidden");
    setTimeout(() => toast.classList.add("hidden"), 2600);
    refreshSaveButtonOnTitle();
  }

  function getSavedProgress() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function refreshSaveButtonOnTitle() {
    const saved = getSavedProgress();
    const btn = $("btn-load-save");
    const preview = $("save-preview");
    if (saved) {
      btn.classList.remove("hidden");
      preview.classList.remove("hidden");
      preview.textContent = `存檔紀錄：森羅絕域 ｜ 體力 ${Math.ceil(saved.hero.hp)}/1000 ｜ K.O. ${saved.ko} ｜ ${saved.savedAt}`;
    } else {
      btn.classList.add("hidden");
      preview.classList.add("hidden");
    }
  }

  function togglePause(forceState = null) {
    if (!gameRunning) return;
    gamePaused = forceState !== null ? forceState : !gamePaused;
    $("pause-modal").classList.toggle("hidden", !gamePaused);
    if (gamePaused) {
      $("pause-stats").textContent = `森羅絕域 ｜ K.O. ${state.ko} ｜ 最高連擊 ${state.maxChain}`;
    }
  }

  function showResultModal(victory) {
    gamePaused = true;
    const modal = $("result-modal");
    modal.classList.remove("hidden");
    $("result-badge").textContent = victory ? "大獲全勝" : "力竭敗退";
    $("result-title").textContent = victory ? "森羅絕域・制霸！" : "南宮問天重傷撤退";
    $("result-desc").textContent = victory
      ? "天晶神威斬破魔窟，凶閻王已被徹底擊倒！"
      : "妖軍勢眾，整頓氣力後再以天晶破敵吧！";
    $("res-ko").textContent = state.ko;
    $("res-chain").textContent = state.maxChain;
    const mins = String(Math.floor(state.elapsed / 60)).padStart(2, "0");
    const secs = String(Math.floor(state.elapsed % 60)).padStart(2, "0");
    $("res-time").textContent = `${mins}:${secs}`;
    let rank = "B";
    if (victory && state.ko >= 35 && state.maxChain >= 25) rank = "S";
    else if (victory) rank = "A";
    else rank = "C";
    $("res-rank").textContent = rank;
  }

  // ================= 18. 遊戲啟動與畫面切換 =================
  function switchScreen(name) {
    Object.values(screens).forEach((s) => s.classList.remove("active"));
    screens[name].classList.add("active");
    if (name === "title") refreshSaveButtonOnTitle();
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 實際邏輯畫布寬高供攝影機使用
    canvas.width = w;
    canvas.height = h;
    checkOrientation();
  }

  let rotateDismissed = false;
  function checkOrientation() {
    const isPortrait = window.innerHeight > window.innerWidth;
    $("rotate-overlay").classList.toggle("hidden", !isPortrait || rotateDismissed);
  }

  async function startBattle(saved = null) {
    SFX.unlock();
    if (!assetsLoaded) await preloadAssets();

    state.elapsed = saved ? saved.elapsed : 0;
    state.ko = saved ? saved.ko : 0;
    state.chain = 0;
    state.maxChain = saved ? saved.maxChain : 0;
    state.chainTimer = 0;
    state.healItems = saved ? saved.healItems : 5;
    state.bossTriggered = saved ? saved.bossTriggered : false;
    state.bossDefeated = false;
    state.shakeTimer = 0;
    state.spawnTimer = 2.0;
    state.visitedZones = new Set(saved ? saved.visitedZones : ["entry"]);
    state.projectiles = [];
    state.effects = [];
    state.floats = [];
    state.pillars = generatePillars();
    state.hero = createHero(saved ? saved.hero : null);
    state.boss = createBoss(saved ? saved.boss : null);

    populateInitialSquads();

    $("pause-modal").classList.add("hidden");
    $("result-modal").classList.add("hidden");
    $("boss-hud").classList.toggle("hidden", !state.bossTriggered);
    $("boss-phase-tag").textContent = state.boss.phase2 ? "狂怒階段" : "森羅絕域";
    $("mission-text").textContent = state.bossTriggered
      ? "最終目標：擊倒森羅王座領主「凶閻王」！"
      : "掃蕩森羅絕域妖軍，前往東北方森羅王座挑戰凶閻王！";

    switchScreen("battle");
    resizeCanvas();
    resetJoystick();

    gameRunning = true;
    gamePaused = false;
    lastTime = performance.now();
    showBanner("第一關：森羅絕域", saved ? "已讀取進度，繼續征戰！" : "長按方向高速移動・輕輕重連續技・二段跳！", 2.4);

    if (rafId) cancelAnimationFrame(rafId);
    const loop = (now) => {
      if (!gameRunning) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (!gamePaused) {
        update(dt);
        render();
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  function stopBattle() {
    gameRunning = false;
    gamePaused = false;
    if (rafId) cancelAnimationFrame(rafId);
    resetJoystick();
    switchScreen("title");
  }

  // ================= 19. 綁定介面按鈕 =================
  $("btn-dismiss-rotate").addEventListener("click", () => {
    rotateDismissed = true;
    $("rotate-overlay").classList.add("hidden");
  });
  $("btn-start-new").addEventListener("click", () => { SFX.unlock(); switchScreen("select"); });
  $("btn-load-save").addEventListener("click", () => {
    const saved = getSavedProgress();
    if (saved) startBattle(saved);
  });
  $("btn-back-title").addEventListener("click", () => switchScreen("title"));
  $("btn-to-stage").addEventListener("click", () => switchScreen("stage"));
  $("btn-back-select").addEventListener("click", () => switchScreen("select"));
  $("btn-launch-battle").addEventListener("click", () => startBattle(null));

  $("btn-pause").addEventListener("click", () => togglePause(true));
  $("btn-resume").addEventListener("click", () => togglePause(false));
  $("btn-save-game").addEventListener("click", saveProgress);
  $("btn-restart").addEventListener("click", () => startBattle(null));
  $("btn-quit-title").addEventListener("click", stopBattle);
  $("btn-play-again").addEventListener("click", () => startBattle(null));
  $("btn-result-title").addEventListener("click", stopBattle);
  $("btn-heal").addEventListener("pointerdown", (e) => { e.preventDefault(); useHealItem(); }, { passive: false });
  $("btn-mute").addEventListener("click", () => {
    const muted = SFX.toggleMute();
    $("btn-mute").textContent = muted ? "🔇" : "🔊";
  });

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("orientationchange", () => setTimeout(resizeCanvas, 200));

  // 初始化
  preloadAssets();
  refreshSaveButtonOnTitle();
  checkOrientation();
})();
