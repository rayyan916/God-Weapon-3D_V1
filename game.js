/* =====================================================================
   神兵玄奇無雙 v5 — 雙俠四兵・雙關領主完整引擎
   角色：南宮問天（天晶 / 神農尺）、玄天邪帝（雙持星宿劫＋疚瘋）
   神兵異能：
     - 神農尺：攻擊附帶「☠劇毒」持續扣血＋命中回血＋主動「🌿神農回春」補HP＋必殺「逍遙無極」八卦毒癒連擊
     - 星宿劫：攻擊施加「⏳時滯減速」（敵人移動與攻速減慢 55%）
     - 疚瘋：發動「🌀精神攻擊」（無視防禦額外精神傷＋令敵人陷入精神錯亂）
     - 玄天邪帝雙必殺：「紛紛擾擾斷風雲」＆「蕭蕭殺殺滅紅塵」（可自由選擇發動）
   關卡：第一關「森羅絕域」（Boss 凶閻王）、第二關「拜火山莊」（Boss 炎神）
   設備優化：手機橫屏響應式自動縮小廣角 + 手動縮放 + iPhone/iPad 防誤放大與真多點觸控
   ===================================================================== */
(() => {
  "use strict";

  const SAVE_KEY = "shenbing_musou_save_v10";
  const LEGACY_SAVE_KEY = "shenbing_musou_save_v9";
  const WORLD_W = 3200;
  const WORLD_D = 1400;

  // ================= 1. iPhone / iPad 防誤縮放 & 多點觸控全域防護 =================
  function installIOSAntiZoomGuards() {
    ["gesturestart", "gesturechange", "gestureend"].forEach((evt) => {
      document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
    });
    document.addEventListener("touchstart", (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    document.addEventListener("touchmove", (e) => {
      if ((e.touches && e.touches.length > 1) || (e.scale && e.scale !== 1)) {
        e.preventDefault();
      }
    }, { passive: false });

    let lastTouchEnd = 0;
    document.addEventListener("touchend", (e) => {
      const now = Date.now();
      const inBattle = !!e.target.closest("#screen-battle");
      const isMenuBtn = (!!e.target.closest("button, .select-card, .stage-card, .wizard-item")) && !e.target.closest(".ctrl-btn");
      if (now - lastTouchEnd <= 320 && (inBattle || !isMenuBtn)) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    }, { passive: false });

    document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });
    document.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("selectstart", (e) => e.preventDefault());

    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", () => {
        window.scrollTo(0, 0);
        if (typeof resizeCanvas === "function") resizeCanvas();
      });
    }
  }
  installIOSAntiZoomGuards();

  // ================= 1.5 全螢幕控制系統（Android / iPad / 電腦原生全螢幕 + iPhone Safari 專享支援） =================
  let compactHudEnabled = false;
  let pausedByIosModal = false;

  const FullscreenMgr = (() => {
    const docEl = document.documentElement;

    function isStandalone() {
      return window.navigator.standalone === true ||
        window.matchMedia("(display-mode: standalone)").matches ||
        window.matchMedia("(display-mode: fullscreen)").matches;
    }

    function isNativeFS() {
      return !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
    }

    function hasNativeApi() {
      // iPhone Safari 通常不支援網頁原生 Fullscreen API
      const isIPhone = /iPhone|iPod/i.test(navigator.userAgent);
      if (isIPhone) return false;
      return !!(docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.msRequestFullscreen);
    }

    function syncUI() {
      const active = isNativeFS() || isStandalone() || compactHudEnabled;
      const btnBattle = $("btn-fullscreen");
      const btnTitle = $("btn-fs-title");
      const btnPause = $("btn-pause-fs");
      const btnCompact = $("btn-toggle-compact");

      if (btnBattle) {
        btnBattle.classList.toggle("active", active);
        btnBattle.textContent = isNativeFS() ? "⤡" : "⛶";
        btnBattle.title = isNativeFS() ? "退出全螢幕" : "切換全螢幕";
      }
      if (btnTitle) {
        btnTitle.classList.toggle("active", active);
        btnTitle.textContent = isNativeFS() ? "⤡ 退出全螢幕" : (isStandalone() ? "✓ 全螢幕模式" : "⛶ 全螢幕");
      }
      if (btnPause) {
        btnPause.textContent = isNativeFS() ? "⤡ 退出全螢幕模式" : "⛶ 切換全螢幕模式";
      }
      if (btnCompact) {
        btnCompact.textContent = compactHudEnabled
          ? "✓ 已開啟「精簡介面」（點擊還原）"
          : "✨ 立即切換「精簡介面」加大戰場視野";
      }
    }

    function showIosGuide() {
      if (gameRunning && !gamePaused) {
        gamePaused = true;
        pausedByIosModal = true;
      }
      $("ios-fs-modal").classList.remove("hidden");
      syncUI();
    }

    function hideIosGuide() {
      $("ios-fs-modal").classList.add("hidden");
      if (pausedByIosModal) {
        pausedByIosModal = false;
        if ($("pause-modal").classList.contains("hidden") && $("result-modal").classList.contains("hidden")) {
          gamePaused = false;
        }
      }
    }

    function toggleCompactHud() {
      compactHudEnabled = !compactHudEnabled;
      document.body.classList.toggle("compact-hud", compactHudEnabled);
      syncUI();
      if (state.hero) {
        addFloat(
          state.hero.x,
          state.hero.y - 135 - state.hero.z,
          compactHudEnabled ? "✨ 已開啟精簡介面・視野最大化" : "已恢復標準介面",
          "#6ef4ff",
          true
        );
      }
    }

    async function toggle() {
      SFX.unlock();
      if (isNativeFS()) {
        try {
          const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
          if (exitFn) await exitFn.call(document);
        } catch (_) {}
        syncUI();
        setTimeout(resizeCanvas, 120);
        return;
      }

      if (isStandalone()) {
        // 已從主畫面開啟為 100% 真全螢幕時，點擊改為切換「精簡介面」進一步加大戰場視野
        toggleCompactHud();
        return;
      }

      if (hasNativeApi()) {
        try {
          const reqFn = docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.msRequestFullscreen;
          const ret = reqFn.call(docEl, { navigationUI: "hide" });
          if (ret && typeof ret.then === "function") await ret;
          // 嘗試鎖定橫屏（Android Chrome 支援）
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock("landscape").catch(() => {});
          }
          window.scrollTo(0, 0);
          syncUI();
          setTimeout(resizeCanvas, 100);
          setTimeout(resizeCanvas, 320);
          return;
        } catch (_) {
          // 若瀏覽器拒絕原生全螢幕，改顯示指引與精簡介面選項
          showIosGuide();
          return;
        }
      }

      // iPhone Safari：顯示真全螢幕教學＋精簡介面快速切換
      showIosGuide();
    }

    ["fullscreenchange", "webkitfullscreenchange", "msfullscreenchange"].forEach((evt) => {
      document.addEventListener(evt, () => {
        window.scrollTo(0, 0);
        syncUI();
        setTimeout(resizeCanvas, 80);
        setTimeout(resizeCanvas, 260);
      });
    });

    return { toggle, syncUI, showIosGuide, hideIosGuide, toggleCompactHud };
  })();


  // ================= 2. Web Audio API 合成音效 =================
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

    function tone(freq, endFreq, dur, type = "triangle", vol = 0.13) {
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
      slash: () => tone(520, 140, 0.11, "sawtooth", 0.10),
      heavy: () => { tone(240, 55, 0.22, "sawtooth", 0.16); tone(120, 40, 0.24, "square", 0.11); },
      combo: () => { tone(680, 220, 0.18, "sawtooth", 0.15); tone(980, 440, 0.22, "triangle", 0.13); },
      hit: () => tone(180, 65, 0.08, "square", 0.10),
      poison: () => tone(310, 190, 0.14, "sine", 0.08),
      slow: () => tone(740, 280, 0.18, "sine", 0.10),
      psychic: () => { tone(880, 320, 0.2, "sawtooth", 0.11); tone(620, 990, 0.18, "sine", 0.09); },
      guard: () => tone(1250, 720, 0.12, "triangle", 0.15),
      jump: () => tone(240, 520, 0.12, "sine", 0.10),
      doubleJump: () => tone(420, 880, 0.15, "sine", 0.12),
      musou: () => {
        tone(440, 880, 0.35, "sawtooth", 0.15);
        setTimeout(() => tone(660, 1320, 0.4, "triangle", 0.15), 90);
      },
      bossRoar: () => tone(150, 48, 0.55, "sawtooth", 0.20),
      heal: () => { tone(520, 780, 0.14, "sine", 0.13); setTimeout(() => tone(780, 1080, 0.18, "sine", 0.13), 100); },
      victory: () => {
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f * 1.02, 0.25, "triangle", 0.15), i * 110));
      }
    };
  })();

  // ================= 3. 完整 68 張資源清單 =================
  const ASSET_LIST = {
    // 場景
    bg_senluo: "assets/bg_senluo.jpg",
    bg_baihuo: "assets/bg_baihuo.jpg",
    // 立繪與兵器
    portrait_wentian: "assets/portrait_wentian.png",
    portrait_xiedi: "assets/portrait_xiedi.png",
    weapon_tianjing: "assets/weapon_tianjing.png",
    weapon_shennong: "assets/weapon_shennong.png",
    weapon_xingxiu: "assets/weapon_xingxiu.png",
    weapon_jiufeng: "assets/weapon_jiufeng.png",
    // 南宮問天（天晶）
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
    // 南宮問天（神農尺）
    hero_sn_idle: "assets/hero_sn_idle.png",
    hero_sn_run: "assets/hero_sn_run.png",
    hero_sn_jump: "assets/hero_sn_jump.png",
    hero_sn_guard: "assets/hero_sn_guard.png",
    hero_sn_light: "assets/hero_sn_light.png",
    hero_sn_heavy: "assets/hero_sn_heavy.png",
    hero_sn_combo: "assets/hero_sn_combo.png",
    hero_sn_musou: "assets/hero_sn_musou.png",
    // 玄天邪帝（雙持星宿劫＋疚瘋）
    xiedi_idle: "assets/xiedi_idle.png",
    xiedi_run: "assets/xiedi_run.png",
    xiedi_jump: "assets/xiedi_jump.png",
    xiedi_guard: "assets/xiedi_guard.png",
    xiedi_light: "assets/xiedi_light.png",
    xiedi_heavy: "assets/xiedi_heavy.png",
    xiedi_musou1: "assets/xiedi_musou1.png",
    xiedi_musou2: "assets/xiedi_musou2.png",
    xiedi_hurt: "assets/xiedi_hurt.png",
    xiedi_ko: "assets/xiedi_ko.png",
    // Boss 1：凶閻王
    boss_idle: "assets/boss_idle.png",
    boss_charge: "assets/boss_charge.png",
    boss_light: "assets/boss_light.png",
    boss_heavy: "assets/boss_heavy.png",
    boss_special: "assets/boss_special.png",
    boss_guard: "assets/boss_guard.png",
    boss_hurt: "assets/boss_hurt.png",
    boss_ko: "assets/boss_ko.png",
    // Boss 2：炎神
    yanshen_idle: "assets/yanshen_idle.png",
    yanshen_charge: "assets/yanshen_charge.png",
    yanshen_light: "assets/yanshen_light.png",
    yanshen_heavy: "assets/yanshen_heavy.png",
    yanshen_special: "assets/yanshen_special.png",
    yanshen_guard: "assets/yanshen_guard.png",
    yanshen_hurt: "assets/yanshen_hurt.png",
    yanshen_ko: "assets/yanshen_ko.png",
    // 森羅絕域妖兵
    enemy_xi: "assets/enemy_xi.png",
    enemy_nu: "assets/enemy_nu.png",
    enemy_spider: "assets/enemy_spider.png",
    enemy_fish: "assets/enemy_fish.png",
    enemy_centipede: "assets/enemy_centipede.png",
    enemy_tiger: "assets/enemy_tiger.png",
    enemy_eagle: "assets/enemy_eagle.png",
    enemy_pangolin: "assets/enemy_pangolin.png",
    // 拜火山莊炎神手下
    fire_duziwei: "assets/fire_duziwei.png",
    fire_etanlang: "assets/fire_etanlang.png",
    fire_yaotiankong: "assets/fire_yaotiankong.png",
    fire_xiongpojun: "assets/fire_xiongpojun.png",
    fire_latiankui: "assets/fire_latiankui.png",
    fire_yinyima: "assets/fire_yinyima.png",
    fire_hentuoluo: "assets/fire_hentuoluo.png",
    fire_guard: "assets/fire_guard.png",
    // v7 新增：三把新神兵魔兵
    weapon_hupo: "assets/weapon_hupo.png",
    weapon_shifang: "assets/weapon_shifang.png",
    weapon_shihun: "assets/weapon_shihun.png",
    // v7 新增：天地盟主・燕王（立繪＋受擊倒地＋虎魄8動作＋十方俱滅8動作）
    portrait_yanwang: "assets/portrait_yanwang.png",
    yanwang_hurt: "assets/yanwang_hurt.png",
    yanwang_ko: "assets/yanwang_ko.png",
    yanwang_hp_idle: "assets/yanwang_hp_idle.png",
    yanwang_hp_run: "assets/yanwang_hp_run.png",
    yanwang_hp_jump: "assets/yanwang_hp_jump.png",
    yanwang_hp_guard: "assets/yanwang_hp_guard.png",
    yanwang_hp_light: "assets/yanwang_hp_light.png",
    yanwang_hp_heavy: "assets/yanwang_hp_heavy.png",
    yanwang_hp_combo: "assets/yanwang_hp_combo.png",
    yanwang_hp_musou: "assets/yanwang_hp_musou.png",
    yanwang_sf_idle: "assets/yanwang_sf_idle.png",
    yanwang_sf_run: "assets/yanwang_sf_run.png",
    yanwang_sf_jump: "assets/yanwang_sf_jump.png",
    yanwang_sf_guard: "assets/yanwang_sf_guard.png",
    yanwang_sf_light: "assets/yanwang_sf_light.png",
    yanwang_sf_heavy: "assets/yanwang_sf_heavy.png",
    yanwang_sf_combo: "assets/yanwang_sf_combo.png",
    yanwang_sf_musou: "assets/yanwang_sf_musou.png",
    // v7 新增：大羅剎宗宗主（立繪＋噬魂8動作＋受擊倒地）
    portrait_luocha: "assets/portrait_luocha.png",
    luocha_idle: "assets/luocha_idle.png",
    luocha_run: "assets/luocha_run.png",
    luocha_jump: "assets/luocha_jump.png",
    luocha_guard: "assets/luocha_guard.png",
    luocha_light: "assets/luocha_light.png",
    luocha_heavy: "assets/luocha_heavy.png",
    luocha_combo: "assets/luocha_combo.png",
    luocha_musou: "assets/luocha_musou.png",
    luocha_hurt: "assets/luocha_hurt.png",
    luocha_ko: "assets/luocha_ko.png",
    // v7 新增：第三關蠻荒背景、Boss 牛郎 8 動作與八大部落手下
    bg_manhuang: "assets/bg_manhuang.jpg",
    niulang_idle: "assets/niulang_idle.png",
    niulang_charge: "assets/niulang_charge.png",
    niulang_light: "assets/niulang_light.png",
    niulang_heavy: "assets/niulang_heavy.png",
    niulang_special: "assets/niulang_special.png",
    niulang_guard: "assets/niulang_guard.png",
    niulang_hurt: "assets/niulang_hurt.png",
    niulang_ko: "assets/niulang_ko.png",
    mh_lion: "assets/mh_lion.png",
    mh_shaman: "assets/mh_shaman.png",
    mh_gorilla: "assets/mh_gorilla.png",
    mh_bull: "assets/mh_bull.png",
    mh_croc: "assets/mh_croc.png",
    mh_owl: "assets/mh_owl.png",
    mh_frog: "assets/mh_frog.png",
    mh_tribesman: "assets/mh_tribesman.png",
    // v8 新增：四把新兵器
    weapon_wuwang: "assets/weapon_wuwang.png",
    weapon_henhun: "assets/weapon_henhun.png",
    weapon_dihen: "assets/weapon_dihen.png",
    weapon_shiquan: "assets/weapon_shiquan.png",
    // v8 新增：三位新主角立繪與受擊倒地
    portrait_tiexin: "assets/portrait_tiexin.png",
    portrait_wuyong: "assets/portrait_wuyong.png",
    portrait_taiping: "assets/portrait_taiping.png",
    tiexin_hurt: "assets/tiexin_hurt.png",
    tiexin_ko: "assets/tiexin_ko.png",
    wuyong_hurt: "assets/wuyong_hurt.png",
    wuyong_ko: "assets/wuyong_ko.png",
    taiping_hurt: "assets/taiping_hurt.png",
    taiping_ko: "assets/taiping_ko.png",
    tiexin_idle: "assets/tiexin_idle.png",
    tiexin_run: "assets/tiexin_run.png",
    tiexin_jump: "assets/tiexin_jump.png",
    tiexin_guard: "assets/tiexin_guard.png",
    tiexin_light: "assets/tiexin_light.png",
    tiexin_heavy: "assets/tiexin_heavy.png",
    tiexin_combo: "assets/tiexin_combo.png",
    tiexin_musou: "assets/tiexin_musou.png",
    wuyong_hh_idle: "assets/wuyong_hh_idle.png",
    wuyong_hh_run: "assets/wuyong_hh_run.png",
    wuyong_hh_jump: "assets/wuyong_hh_jump.png",
    wuyong_hh_guard: "assets/wuyong_hh_guard.png",
    wuyong_hh_light: "assets/wuyong_hh_light.png",
    wuyong_hh_heavy: "assets/wuyong_hh_heavy.png",
    wuyong_hh_combo: "assets/wuyong_hh_combo.png",
    wuyong_hh_musou: "assets/wuyong_hh_musou.png",
    wuyong_sh_idle: "assets/wuyong_sh_idle.png",
    wuyong_sh_run: "assets/wuyong_sh_run.png",
    wuyong_sh_jump: "assets/wuyong_sh_jump.png",
    wuyong_sh_guard: "assets/wuyong_sh_guard.png",
    wuyong_sh_light: "assets/wuyong_sh_light.png",
    wuyong_sh_heavy: "assets/wuyong_sh_heavy.png",
    wuyong_sh_combo: "assets/wuyong_sh_combo.png",
    wuyong_sh_musou: "assets/wuyong_sh_musou.png",
    wuyong_dh_idle: "assets/wuyong_dh_idle.png",
    wuyong_dh_run: "assets/wuyong_dh_run.png",
    wuyong_dh_jump: "assets/wuyong_dh_jump.png",
    wuyong_dh_guard: "assets/wuyong_dh_guard.png",
    wuyong_dh_light: "assets/wuyong_dh_light.png",
    wuyong_dh_heavy: "assets/wuyong_dh_heavy.png",
    wuyong_dh_combo: "assets/wuyong_dh_combo.png",
    wuyong_dh_musou: "assets/wuyong_dh_musou.png",
    taiping_tj_idle: "assets/taiping_tj_idle.png",
    taiping_tj_run: "assets/taiping_tj_run.png",
    taiping_tj_jump: "assets/taiping_tj_jump.png",
    taiping_tj_guard: "assets/taiping_tj_guard.png",
    taiping_tj_light: "assets/taiping_tj_light.png",
    taiping_tj_heavy: "assets/taiping_tj_heavy.png",
    taiping_tj_combo: "assets/taiping_tj_combo.png",
    taiping_tj_musou: "assets/taiping_tj_musou.png",
    taiping_dual_idle: "assets/taiping_dual_idle.png",
    taiping_dual_run: "assets/taiping_dual_run.png",
    taiping_dual_jump: "assets/taiping_dual_jump.png",
    taiping_dual_guard: "assets/taiping_dual_guard.png",
    taiping_dual_light: "assets/taiping_dual_light.png",
    taiping_dual_heavy: "assets/taiping_dual_heavy.png",
    taiping_dual_musou1: "assets/taiping_dual_musou1.png",
    taiping_dual_musou2: "assets/taiping_dual_musou2.png",
    taiping_sq_idle: "assets/taiping_sq_idle.png",
    taiping_sq_run: "assets/taiping_sq_run.png",
    taiping_sq_jump: "assets/taiping_sq_jump.png",
    taiping_sq_guard: "assets/taiping_sq_guard.png",
    taiping_sq_light: "assets/taiping_sq_light.png",
    taiping_sq_heavy: "assets/taiping_sq_heavy.png",
    taiping_sq_combo: "assets/taiping_sq_combo.png",
    taiping_sq_musou: "assets/taiping_sq_musou.png",
    // v9 新增：五色天晶、邪皇、豪傑、東方問世
    weapon_wusetianjing: "assets/weapon_wusetianjing.png",
    weapon_xiehuang: "assets/weapon_xiehuang.png",
    portrait_haojie: "assets/portrait_haojie.png",
    portrait_wenshi: "assets/portrait_wenshi.png",
    haojie_hurt: "assets/haojie_hurt.png",
    haojie_ko: "assets/haojie_ko.png",
    wenshi_hurt: "assets/wenshi_hurt.png",
    wenshi_ko: "assets/wenshi_ko.png",
    // v9 新增：三大新地域背景
    bg_tiandimeng: "assets/bg_tiandimeng.jpg",
    bg_yaomeng: "assets/bg_yaomeng.jpg",
    bg_tianbigao: "assets/bg_tianbigao.jpg",
    haojie_idle: "assets/haojie_idle.png",
    haojie_run: "assets/haojie_run.png",
    haojie_jump: "assets/haojie_jump.png",
    haojie_guard: "assets/haojie_guard.png",
    haojie_light: "assets/haojie_light.png",
    haojie_heavy: "assets/haojie_heavy.png",
    haojie_combo: "assets/haojie_combo.png",
    haojie_musou: "assets/haojie_musou.png",
    wenshi_idle: "assets/wenshi_idle.png",
    wenshi_run: "assets/wenshi_run.png",
    wenshi_jump: "assets/wenshi_jump.png",
    wenshi_guard: "assets/wenshi_guard.png",
    wenshi_light: "assets/wenshi_light.png",
    wenshi_heavy: "assets/wenshi_heavy.png",
    wenshi_combo: "assets/wenshi_combo.png",
    wenshi_musou: "assets/wenshi_musou.png",
    tdmz_idle: "assets/tdmz_idle.png",
    tdmz_charge: "assets/tdmz_charge.png",
    tdmz_light: "assets/tdmz_light.png",
    tdmz_heavy: "assets/tdmz_heavy.png",
    tdmz_special: "assets/tdmz_special.png",
    tdmz_guard: "assets/tdmz_guard.png",
    tdmz_hurt: "assets/tdmz_hurt.png",
    tdmz_ko: "assets/tdmz_ko.png",
    jiuqiansui_idle: "assets/jiuqiansui_idle.png",
    jiuqiansui_charge: "assets/jiuqiansui_charge.png",
    jiuqiansui_light: "assets/jiuqiansui_light.png",
    jiuqiansui_heavy: "assets/jiuqiansui_heavy.png",
    jiuqiansui_special: "assets/jiuqiansui_special.png",
    jiuqiansui_guard: "assets/jiuqiansui_guard.png",
    jiuqiansui_hurt: "assets/jiuqiansui_hurt.png",
    jiuqiansui_ko: "assets/jiuqiansui_ko.png",
    kuaihuo_idle: "assets/kuaihuo_idle.png",
    kuaihuo_charge: "assets/kuaihuo_charge.png",
    kuaihuo_light: "assets/kuaihuo_light.png",
    kuaihuo_heavy: "assets/kuaihuo_heavy.png",
    kuaihuo_special: "assets/kuaihuo_special.png",
    kuaihuo_guard: "assets/kuaihuo_guard.png",
    kuaihuo_hurt: "assets/kuaihuo_hurt.png",
    kuaihuo_ko: "assets/kuaihuo_ko.png",
    tdm_taibao: "assets/tdm_taibao.png",
    tdm_jinjia: "assets/tdm_jinjia.png",
    tdm_panguan: "assets/tdm_panguan.png",
    tdm_feima: "assets/tdm_feima.png",
    tdm_xuezong: "assets/tdm_xuezong.png",
    tdm_yaoshi: "assets/tdm_yaoshi.png",
    ym_jiulie: "assets/ym_jiulie.png",
    ym_miejue: "assets/ym_miejue.png",
    ym_huyuan: "assets/ym_huyuan.png",
    ym_wuyin: "assets/ym_wuyin.png",
    ym_yaohou: "assets/ym_yaohou.png",
    ym_heixin: "assets/ym_heixin.png",
    kh_rishen: "assets/kh_rishen.png",
    kh_yueshen: "assets/kh_yueshen.png",
    kh_dajun: "assets/kh_dajun.png",
    kh_feijun: "assets/kh_feijun.png",
    kh_qishi: "assets/kh_qishi.png",
    kh_bingjun: "assets/kh_bingjun.png",
    // v10 新增：天子傳奇聯動五主角五神兵與極樂寺
    weapon_wanlei: "assets/weapon_wanlei.png",
    weapon_diyulei: "assets/weapon_diyulei.png",
    weapon_chunyang: "assets/weapon_chunyang.png",
    weapon_langya: "assets/weapon_langya.png",
    weapon_taiyuan: "assets/weapon_taiyuan.png",
    portrait_shimin: "assets/portrait_shimin.png",
    portrait_xuangang: "assets/portrait_xuangang.png",
    portrait_chunfeng: "assets/portrait_chunfeng.png",
    portrait_jiancheng: "assets/portrait_jiancheng.png",
    portrait_yangdi: "assets/portrait_yangdi.png",
    bg_jilesi: "assets/bg_jilesi.jpg",
    shimin_idle: "assets/shimin_idle.png",
    shimin_run: "assets/shimin_run.png",
    shimin_jump: "assets/shimin_jump.png",
    shimin_guard: "assets/shimin_guard.png",
    shimin_light: "assets/shimin_light.png",
    shimin_heavy: "assets/shimin_heavy.png",
    shimin_combo: "assets/shimin_combo.png",
    shimin_musou: "assets/shimin_musou.png",
    shimin_hurt: "assets/shimin_hurt.png",
    shimin_ko: "assets/shimin_ko.png",
    xuangang_idle: "assets/xuangang_idle.png",
    xuangang_run: "assets/xuangang_run.png",
    xuangang_jump: "assets/xuangang_jump.png",
    xuangang_guard: "assets/xuangang_guard.png",
    xuangang_light: "assets/xuangang_light.png",
    xuangang_heavy: "assets/xuangang_heavy.png",
    xuangang_combo: "assets/xuangang_combo.png",
    xuangang_musou: "assets/xuangang_musou.png",
    xuangang_hurt: "assets/xuangang_hurt.png",
    xuangang_ko: "assets/xuangang_ko.png",
    chunfeng_idle: "assets/chunfeng_idle.png",
    chunfeng_run: "assets/chunfeng_run.png",
    chunfeng_jump: "assets/chunfeng_jump.png",
    chunfeng_guard: "assets/chunfeng_guard.png",
    chunfeng_light: "assets/chunfeng_light.png",
    chunfeng_heavy: "assets/chunfeng_heavy.png",
    chunfeng_combo: "assets/chunfeng_combo.png",
    chunfeng_musou: "assets/chunfeng_musou.png",
    chunfeng_hurt: "assets/chunfeng_hurt.png",
    chunfeng_ko: "assets/chunfeng_ko.png",
    jiancheng_idle: "assets/jiancheng_idle.png",
    jiancheng_run: "assets/jiancheng_run.png",
    jiancheng_jump: "assets/jiancheng_jump.png",
    jiancheng_guard: "assets/jiancheng_guard.png",
    jiancheng_light: "assets/jiancheng_light.png",
    jiancheng_heavy: "assets/jiancheng_heavy.png",
    jiancheng_combo: "assets/jiancheng_combo.png",
    jiancheng_musou: "assets/jiancheng_musou.png",
    jiancheng_hurt: "assets/jiancheng_hurt.png",
    jiancheng_ko: "assets/jiancheng_ko.png",
    yangdi_idle: "assets/yangdi_idle.png",
    yangdi_run: "assets/yangdi_run.png",
    yangdi_jump: "assets/yangdi_jump.png",
    yangdi_guard: "assets/yangdi_guard.png",
    yangdi_light: "assets/yangdi_light.png",
    yangdi_heavy: "assets/yangdi_heavy.png",
    yangdi_combo: "assets/yangdi_combo.png",
    yangdi_musou: "assets/yangdi_musou.png",
    yangdi_hurt: "assets/yangdi_hurt.png",
    yangdi_ko: "assets/yangdi_ko.png",
    moheye_idle: "assets/moheye_idle.png",
    moheye_charge: "assets/moheye_charge.png",
    moheye_light: "assets/moheye_light.png",
    moheye_heavy: "assets/moheye_heavy.png",
    moheye_special: "assets/moheye_special.png",
    moheye_guard: "assets/moheye_guard.png",
    moheye_hurt: "assets/moheye_hurt.png",
    moheye_ko: "assets/moheye_ko.png",
    jl_jingang: "assets/jl_jingang.png",
    jl_luohan: "assets/jl_luohan.png",
    jl_pusa: "assets/jl_pusa.png",
    jl_leishen: "assets/jl_leishen.png",
    jl_guanyin: "assets/jl_guanyin.png"
  };

  const IMG = {};
  let assetsLoaded = true;

  function loadImageKey(key) {
    if (IMG[key]) return Promise.resolve();
    const src = ASSET_LIST[key];
    if (!src) return Promise.resolve();
    return new Promise((res) => {
      const im = new Image();
      let done = false;
      const finish = () => { if (!done) { done = true; res(); } };
      im.onload = finish;
      im.onerror = finish;
      setTimeout(finish, 2500);
      im.src = src;
      IMG[key] = im;
    });
  }

  function preloadAssets() {
    // 僅先輕量預載封面與預設主角圖，避免一次搶載 331 張圖卡住手機
    ["bg_senluo", "portrait_wentian", "hero_idle", "boss_idle", "weapon_tianjing"].forEach((k) => loadImageKey(k));
    return Promise.resolve();
  }

  function preloadBattleAssets(heroId, weaponId, stageId) {
    const keys = new Set(["weapon_xingxiu", "weapon_jiufeng", "weapon_shifang"]);
    const stCfg = STAGE_CONFIGS[stageId] || STAGE_CONFIGS.senluo;
    keys.add(stCfg.bgKey);
    const bPfx = stCfg.boss.prefix + "_";
    ["idle", "charge", "light", "heavy", "special", "guard", "hurt", "ko"].forEach((s) => keys.add(bPfx + s));
    stCfg.enemies.forEach((e) => keys.add(e.img));

    let hPfx = "hero_";
    if (heroId === "wentian") hPfx = weaponId === "shennong" ? "hero_sn_" : "hero_";
    else if (heroId === "xiedi") hPfx = "xiedi_";
    else if (heroId === "yanwang") hPfx = weaponId === "shifang" ? "yanwang_sf_" : "yanwang_hp_";
    else if (heroId === "luocha") hPfx = "luocha_";
    else if (heroId === "tiexin") hPfx = "tiexin_";
    else if (heroId === "wuyong") hPfx = weaponId === "henhun" ? "wuyong_hh_" : (weaponId === "dihen" ? "wuyong_dh_" : "wuyong_sh_");
    else if (heroId === "taiping") hPfx = weaponId === "dual_xiedi" ? "taiping_dual_" : (weaponId === "shiquan" ? "taiping_sq_" : "taiping_tj_");
    else hPfx = `${heroId}_`;

    const baseHero = heroId === "wentian" ? "hero_" : `${heroId}_`;
    keys.add(baseHero + "hurt");
    keys.add(baseHero + "ko");
    ["idle", "run", "jump", "guard", "light", "heavy", "combo", "musou", "musou1", "musou2"].forEach((s) => {
      if (ASSET_LIST[hPfx + s]) keys.add(hPfx + s);
    });

    return Promise.all(Array.from(keys).map(loadImageKey));
  }

  // ================= 4. 關卡與領主設定檔（森羅絕域 / 拜火山莊） =================
  const STAGE_CONFIGS = {
    senluo: {
      id: "senluo",
      name: "森羅絕域",
      bgKey: "bg_senluo",
      floorColors: ["rgba(10, 24, 28, 0.0)", "rgba(16, 36, 40, 0.45)", "rgba(18, 34, 38, 0.62)", "rgba(9, 18, 22, 0.80)"],
      gridColor: "rgba(112, 224, 202, 0.16)",
      borderColor: "rgba(116, 228, 200, 0.34)",
      pillarColors: ["#4c6668", "#2b4044", "#142126", "#587678"],
      zoneStroke: "rgba(72, 232, 205, 0.32)",
      torchGlow: ["rgba(255, 240, 140, 0.95)", "rgba(255, 138, 45, 0.7)", "rgba(255, 90, 20, 0)"],
      zones: [
        { id: "entry",  name: "遺跡入口", x: 380,  y: 1050, r: 340 },
        { id: "mist",   name: "毒霧石壇", x: 760,  y: 380,  r: 360 },
        { id: "bridge", name: "幽冥吊橋", x: 1600, y: 740,  r: 380 },
        { id: "altar",  name: "白骨祭台", x: 2220, y: 1120, r: 360 },
        { id: "throne", name: "森羅王座", x: 2780, y: 420,  r: 420, isBoss: true }
      ],
      boss: {
        id: "xiongyan",
        name: "凶閻王",
        title: "凶閻王 — 領主",
        maxHp: 3500,
        prefix: "boss",
        phase2Title: "凶閻王・魔性爆發！",
        phase2Sub: "森羅絕域震動！小心重砸衝擊波與援軍！",
        slashColor: "#ff4d4d",
        fireNova: false
      },
      enemies: [
        { key: "nu",        name: "怒無常",   troop: "步兵", img: "enemy_nu",        hp: 150, speed: 125, dmg: 38, range: 95,  h: 152, color: "#ff884d" },
        { key: "centipede", name: "蜈蚣妖",   troop: "步兵", img: "enemy_centipede", hp: 110, speed: 145, dmg: 28, range: 85,  h: 136, color: "#ff5c33" },
        { key: "pangolin",  name: "穿山甲妖", troop: "步兵", img: "enemy_pangolin",  hp: 165, speed: 115, dmg: 34, range: 88,  h: 142, color: "#7cc8e6" },
        { key: "tiger",     name: "虎妖",     troop: "騎兵", img: "enemy_tiger",     hp: 185, speed: 220, dmg: 48, range: 105, h: 156, color: "#ffaa22", isRush: true },
        { key: "eagle",     name: "鷹妖",     troop: "騎兵", img: "enemy_eagle",     hp: 140, speed: 245, dmg: 42, range: 110, h: 154, color: "#d6b06b", isRush: true },
        { key: "xi",        name: "喜無常",   troop: "弓兵", img: "enemy_xi",        hp: 130, speed: 110, dmg: 32, range: 430, h: 148, color: "#c97aff", isRanged: true, projColor: "#c97aff" },
        { key: "spider",    name: "黑寡婦",   troop: "弓兵", img: "enemy_spider",    hp: 105, speed: 135, dmg: 26, range: 400, h: 138, color: "#ffe14d", isRanged: true, projColor: "#ffe14d" },
        { key: "fish",      name: "獅魚妖",   troop: "弓兵", img: "enemy_fish",      hp: 135, speed: 120, dmg: 30, range: 440, h: 146, color: "#4dffb8", isRanged: true, projColor: "#4dffb8" }
      ]
    },
    baihuo: {
      id: "baihuo",
      name: "拜火山莊",
      bgKey: "bg_baihuo",
      floorColors: ["rgba(28, 10, 6, 0.0)", "rgba(44, 16, 10, 0.45)", "rgba(38, 14, 10, 0.64)", "rgba(20, 8, 6, 0.84)"],
      gridColor: "rgba(255, 138, 66, 0.18)",
      borderColor: "rgba(255, 128, 52, 0.42)",
      pillarColors: ["#5e3429", "#3d1e17", "#1e0d0a", "#783f2f"],
      zoneStroke: "rgba(255, 146, 56, 0.38)",
      torchGlow: ["rgba(255, 245, 175, 0.98)", "rgba(255, 92, 24, 0.82)", "rgba(220, 28, 10, 0)"],
      zones: [
        { id: "entry",  name: "火山棧道", x: 380,  y: 1050, r: 340 },
        { id: "bridge", name: "熔岩拱橋", x: 820,  y: 420,  r: 360 },
        { id: "hall",   name: "拜火前殿", x: 1600, y: 740,  r: 380 },
        { id: "lava",   name: "煉獄火池", x: 2220, y: 1120, r: 360 },
        { id: "throne", name: "烈焰聖壇", x: 2780, y: 420,  r: 420, isBoss: true }
      ],
      boss: {
        id: "yanshen",
        name: "炎神",
        title: "天尊使・炎神",
        maxHp: 4200,
        prefix: "yanshen",
        phase2Title: "炎神・焚天烈焰！",
        phase2Sub: "烈焰鐮刀引爆全場火球，拜火教眾全軍總攻！",
        slashColor: "#ff7b24",
        fireNova: true
      },
      enemies: [
        // 步兵近戰
        { key: "xiongpojun",  name: "凶破軍",   troop: "步兵", img: "fire_xiongpojun",  hp: 190, speed: 120, dmg: 44, range: 100, h: 156, color: "#e6b873" },
        { key: "latiankui",   name: "辣天魁",   troop: "步兵", img: "fire_latiankui",   hp: 165, speed: 145, dmg: 40, range: 105, h: 146, color: "#ffaa33" },
        { key: "guard",       name: "拜火炎兵", troop: "步兵", img: "fire_guard",       hp: 150, speed: 130, dmg: 35, range: 92,  h: 146, color: "#ff5522" },
        // 騎兵高速突擊
        { key: "duziwei",     name: "毒紫微",   troop: "騎兵", img: "fire_duziwei",     hp: 170, speed: 235, dmg: 46, range: 100, h: 148, color: "#d56bff", isRush: true },
        { key: "etanlang",    name: "惡貪狼",   troop: "騎兵", img: "fire_etanlang",    hp: 180, speed: 225, dmg: 48, range: 112, h: 154, color: "#6ef28b", isRush: true },
        // 弓兵遠程攻擊
        { key: "yaotiankong", name: "妖天空",   troop: "弓兵", img: "fire_yaotiankong", hp: 145, speed: 125, dmg: 34, range: 440, h: 146, color: "#a47aff", isRanged: true, projColor: "#b88cff" },
        { key: "yinyima",     name: "陰驛馬",   troop: "弓兵", img: "fire_yinyima",     hp: 125, speed: 140, dmg: 32, range: 450, h: 144, color: "#ffe259", isRanged: true, projColor: "#ffe259" },
        { key: "hentuoluo",   name: "狠陀羅",   troop: "弓兵", img: "fire_hentuoluo",   hp: 140, speed: 135, dmg: 38, range: 420, h: 146, color: "#ff6633", isRanged: true, projColor: "#ff6633" }
      ]
    },
    manhuang: {
      id: "manhuang",
      name: "蠻荒",
      bgKey: "bg_manhuang",
      floorColors: ["rgba(18, 26, 14, 0.0)", "rgba(32, 42, 22, 0.44)", "rgba(36, 34, 18, 0.62)", "rgba(18, 18, 10, 0.82)"],
      gridColor: "rgba(184, 214, 112, 0.16)",
      borderColor: "rgba(212, 182, 92, 0.38)",
      pillarColors: ["#5a4b34", "#3b3020", "#1e170e", "#766242"],
      zoneStroke: "rgba(232, 196, 88, 0.38)",
      torchGlow: ["rgba(255, 245, 165, 0.96)", "rgba(255, 142, 38, 0.78)", "rgba(210, 62, 12, 0)"],
      zones: [
        { id: "entry",  name: "蠻荒密林", x: 380,  y: 1050, r: 340 },
        { id: "canyon", name: "獸王峽谷", x: 820,  y: 420,  r: 360 },
        { id: "totem",  name: "圖騰古道", x: 1600, y: 740,  r: 380 },
        { id: "swamp",  name: "巫毒沼澤", x: 2220, y: 1120, r: 360 },
        { id: "throne", name: "蠻荒祭壇", x: 2780, y: 420,  r: 420, isBoss: true }
      ],
      boss: {
        id: "niulang",
        name: "牛郎",
        title: "蠻荒霸主・牛郎（虎魄）",
        maxHp: 4800,
        prefix: "niulang",
        phase2Title: "牛郎・虎魄重光・天地稱皇！",
        phase2Sub: "虎魄神刀爆發熾橙烈焰衝擊波，獸人部落全軍總攻！",
        slashColor: "#ff8c24",
        fireNova: true
      },
      enemies: [
        { key: "lion",      name: "剛拳獅王",     troop: "步兵", img: "mh_lion",      hp: 210, speed: 132, dmg: 48, range: 102, h: 158, color: "#f2a949" },
        { key: "gorilla",   name: "巨臂猩王",     troop: "步兵", img: "mh_gorilla",   hp: 235, speed: 115, dmg: 52, range: 108, h: 164, color: "#7aa0c4" },
        { key: "bull",      name: "尖角牛",       troop: "步兵", img: "mh_bull",      hp: 200, speed: 128, dmg: 46, range: 100, h: 156, color: "#d95b43" },
        { key: "tribesman", name: "蠻荒部落戰士", troop: "步兵", img: "mh_tribesman", hp: 155, speed: 145, dmg: 38, range: 98,  h: 146, color: "#d4a36a" },
        { key: "croc",      name: "獠牙鱷",       troop: "騎兵", img: "mh_croc",      hp: 190, speed: 235, dmg: 48, range: 106, h: 152, color: "#58d66b", isRush: true },
        { key: "owl",       name: "銳眼鷹",       troop: "騎兵", img: "mh_owl",       hp: 165, speed: 255, dmg: 44, range: 112, h: 150, color: "#d9b477", isRush: true },
        { key: "shaman",    name: "巫毒祭師",     troop: "弓兵", img: "mh_shaman",    hp: 150, speed: 120, dmg: 36, range: 450, h: 148, color: "#4de6c2", isRanged: true, projColor: "#6bffb8" },
        { key: "frog",      name: "涎毒蛙",       troop: "弓兵", img: "mh_frog",      hp: 160, speed: 130, dmg: 34, range: 420, h: 132, color: "#8ee63b", isRanged: true, projColor: "#9eff42" }
      ]
    },
    tiandimeng: {
      id: "tiandimeng",
      name: "天地盟總壇",
      bgKey: "bg_tiandimeng",
      floorColors: ["rgba(22, 14, 12, 0.0)", "rgba(38, 22, 16, 0.45)", "rgba(34, 24, 20, 0.64)", "rgba(16, 12, 12, 0.84)"],
      gridColor: "rgba(245, 178, 72, 0.16)",
      borderColor: "rgba(232, 142, 62, 0.4)",
      pillarColors: ["#6e3b2c", "#472318", "#24100b", "#8a4c38"],
      zoneStroke: "rgba(255, 172, 72, 0.38)",
      torchGlow: ["rgba(255, 240, 160, 0.96)", "rgba(255, 120, 36, 0.78)", "rgba(200, 42, 12, 0)"],
      zones: [
        { id: "entry",   name: "臨海山門", x: 380,  y: 1050, r: 340 },
        { id: "guard",   name: "近衛演武場", x: 820,  y: 420,  r: 360 },
        { id: "court",   name: "刑法審判台", x: 1600, y: 740,  r: 380 },
        { id: "hall",    name: "總務雪廊", x: 2220, y: 1120, r: 360 },
        { id: "throne",  name: "天地霸殿", x: 2780, y: 420,  r: 420, isBoss: true }
      ],
      boss: {
        id: "tdmz",
        name: "天地盟主",
        title: "金甲天神・天地盟主",
        maxHp: 5400,
        prefix: "tdmz",
        phase2Title: "天地盟主・雷火霸氣爆發！",
        phase2Sub: "金甲雷霆震動天地盟總壇，內務府精銳全軍壓境！",
        slashColor: "#ffaa24",
        fireNova: true
      },
      enemies: [
        { key: "taibao",  name: "蓋世太保", troop: "步兵", img: "tdm_taibao",  hp: 245, speed: 138, dmg: 52, range: 112, h: 162, color: "#ffd24d" },
        { key: "jinjia",  name: "金甲近衛", troop: "步兵", img: "tdm_jinjia",  hp: 185, speed: 132, dmg: 42, range: 106, h: 150, color: "#f0a838" },
        { key: "panguan", name: "鐵面判官", troop: "步兵", img: "tdm_panguan", hp: 225, speed: 146, dmg: 50, range: 105, h: 154, color: "#6ef2ff" },
        { key: "feima",   name: "飛馬密尉", troop: "騎兵", img: "tdm_feima",   hp: 175, speed: 260, dmg: 46, range: 104, h: 150, color: "#d6b078", isRush: true },
        { key: "xuezong", name: "雪總管",   troop: "弓兵", img: "tdm_xuezong", hp: 205, speed: 132, dmg: 44, range: 460, h: 152, color: "#b8f4ff", isRanged: true, projColor: "#8ceeff" },
        { key: "yaoshi",  name: "藥石靈",   troop: "弓兵", img: "tdm_yaoshi",  hp: 165, speed: 122, dmg: 38, range: 440, h: 144, color: "#88e65c", isRanged: true, projColor: "#7dff66" }
      ]
    },
    yaomeng: {
      id: "yaomeng",
      name: "妖盟總壇",
      bgKey: "bg_yaomeng",
      floorColors: ["rgba(26, 10, 22, 0.0)", "rgba(44, 16, 36, 0.46)", "rgba(38, 14, 30, 0.66)", "rgba(18, 6, 16, 0.85)"],
      gridColor: "rgba(232, 118, 255, 0.16)",
      borderColor: "rgba(255, 128, 88, 0.42)",
      pillarColors: ["#5e2948", "#3d182f", "#1c0a16", "#7a355e"],
      zoneStroke: "rgba(232, 118, 255, 0.4)",
      torchGlow: ["rgba(255, 210, 255, 0.96)", "rgba(218, 72, 255, 0.78)", "rgba(128, 16, 180, 0)"],
      zones: [
        { id: "entry",   name: "陰山懸橋", x: 380,  y: 1050, r: 340 },
        { id: "gate",    name: "三公邪關", x: 820,  y: 420,  r: 360 },
        { id: "palace",  name: "逆天毒宮", x: 1600, y: 740,  r: 380 },
        { id: "forge",   name: "火雲妖堡", x: 2220, y: 1120, r: 360 },
        { id: "throne",  name: "聖盟邪殿", x: 2780, y: 420,  r: 420, isBoss: true }
      ],
      boss: {
        id: "jiuqiansui",
        name: "妖盟盟主・九千歲",
        title: "蓋世無敵・九千歲",
        maxHp: 6000,
        prefix: "jiuqiansui",
        phase2Title: "九千歲・紫龍雷邪爆發！",
        phase2Sub: "妖盟聖主引動九天紫雷魔龍，聖盟三公四帥傾巢而出！",
        slashColor: "#d946ff",
        fireNova: true
      },
      enemies: [
        { key: "jiulie",  name: "九烈神君", troop: "步兵", img: "ym_jiulie",  hp: 265, speed: 126, dmg: 56, range: 112, h: 166, color: "#c4d4e6" },
        { key: "miejue",  name: "滅絕公",   troop: "步兵", img: "ym_miejue",  hp: 235, speed: 145, dmg: 52, range: 110, h: 156, color: "#b56bff" },
        { key: "huyuan",  name: "虎垣公",   troop: "步兵", img: "ym_huyuan",  hp: 215, speed: 142, dmg: 48, range: 104, h: 150, color: "#ff9933" },
        { key: "wuyin",   name: "舞陰公",   troop: "騎兵", img: "ym_wuyin",   hp: 195, speed: 265, dmg: 48, range: 108, h: 148, color: "#f0b866", isRush: true },
        { key: "yaohou",  name: "東聖妖后", troop: "弓兵", img: "ym_yaohou",  hp: 210, speed: 130, dmg: 46, range: 470, h: 156, color: "#ffe066", isRanged: true, projColor: "#e67aff" },
        { key: "heixin",  name: "黑心老妖", troop: "弓兵", img: "ym_heixin",  hp: 190, speed: 125, dmg: 42, range: 455, h: 148, color: "#52f08b", isRanged: true, projColor: "#52ff88" }
      ]
    },
    tianbigao: {
      id: "tianbigao",
      name: "樂域天比高",
      bgKey: "bg_tianbigao",
      floorColors: ["rgba(14, 24, 26, 0.0)", "rgba(24, 38, 40, 0.42)", "rgba(28, 36, 36, 0.60)", "rgba(14, 20, 22, 0.80)"],
      gridColor: "rgba(132, 238, 212, 0.18)",
      borderColor: "rgba(245, 206, 98, 0.42)",
      pillarColors: ["#5a6e66", "#394a44", "#1b2622", "#789186"],
      zoneStroke: "rgba(255, 220, 110, 0.42)",
      torchGlow: ["rgba(255, 250, 195, 0.96)", "rgba(110, 245, 205, 0.72)", "rgba(45, 190, 160, 0)"],
      zones: [
        { id: "entry",   name: "東海島門", x: 380,  y: 1050, r: 340 },
        { id: "gate",    name: "日月生死門", x: 820,  y: 420,  r: 360 },
        { id: "valley",  name: "梅谷奇陣", x: 1600, y: 740,  r: 380 },
        { id: "pavilion",name: "雲海仙閣", x: 2220, y: 1120, r: 360 },
        { id: "throne",  name: "天比高絕頂", x: 2780, y: 420,  r: 420, isBoss: true }
      ],
      boss: {
        id: "kuaihuo",
        name: "快活神仙",
        title: "樂域至尊・快活神仙",
        maxHp: 6600,
        prefix: "kuaihuo",
        phase2Title: "快活神仙・逍遙御風極境！",
        phase2Sub: "天比高雲海翻湧，快活神仙全力催動無上仙氣！",
        slashColor: "#ffe066",
        fireNova: true
      },
      enemies: [
        { key: "rishen",  name: "日門神",   troop: "步兵", img: "kh_rishen",  hp: 260, speed: 138, dmg: 54, range: 118, h: 160, color: "#ff9933" },
        { key: "yueshen", name: "月門神",   troop: "步兵", img: "kh_yueshen", hp: 255, speed: 140, dmg: 54, range: 116, h: 158, color: "#ffe680" },
        { key: "dajun",   name: "梅谷大俊", troop: "步兵", img: "kh_dajun",   hp: 230, speed: 135, dmg: 48, range: 102, h: 152, color: "#c97aff" },
        { key: "feijun",  name: "梅谷飛俊", troop: "騎兵", img: "kh_feijun",  hp: 195, speed: 270, dmg: 50, range: 106, h: 148, color: "#68e678", isRush: true },
        { key: "qishi",   name: "樂域奇士", troop: "弓兵", img: "kh_qishi",   hp: 205, speed: 132, dmg: 46, range: 470, h: 152, color: "#ffe066", isRanged: true, projColor: "#ffe066" },
        { key: "bingjun", name: "梅谷冰俊", troop: "弓兵", img: "kh_bingjun", hp: 185, speed: 128, dmg: 44, range: 455, h: 136, color: "#7ceeff", isRanged: true, projColor: "#6ef4ff" }
      ]
    },
    jilesi: {
      id: "jilesi",
      name: "極樂寺",
      bgKey: "bg_jilesi",
      floorColors: ["rgba(24, 16, 10, 0.0)", "rgba(42, 28, 14, 0.44)", "rgba(38, 24, 16, 0.62)", "rgba(18, 12, 8, 0.82)"],
      gridColor: "rgba(255, 212, 92, 0.18)",
      borderColor: "rgba(245, 192, 72, 0.45)",
      pillarColors: ["#785224", "#4f3414", "#261808", "#96682e"],
      zoneStroke: "rgba(255, 216, 88, 0.42)",
      torchGlow: ["rgba(255, 248, 185, 0.98)", "rgba(255, 178, 52, 0.78)", "rgba(210, 92, 16, 0)"],
      zones: [
        { id: "entry",   name: "極樂山門", x: 380,  y: 1050, r: 340 },
        { id: "hall1",   name: "法刑金剛殿", x: 820,  y: 420,  r: 360 },
        { id: "hall2",   name: "羅漢卸勁廊", x: 1600, y: 740,  r: 380 },
        { id: "hall3",   name: "菩薩烈焰台", x: 2220, y: 1120, r: 360 },
        { id: "throne",  name: "極樂大佛殿", x: 2780, y: 420,  r: 420, isBoss: true }
      ],
      boss: {
        id: "moheye",
        name: "摩訶葉",
        title: "極樂正宗宗主・摩訶葉",
        maxHp: 7200,
        prefix: "moheye",
        phase2Title: "摩訶葉・六神訣・如來破！",
        phase2Sub: "天上地下唯我無敵！無量佛光震動極樂寺，五部眾全力護法！",
        slashColor: "#ffe066",
        fireNova: true
      },
      enemies: [
        { key: "jingang", name: "法刑部・金剛解", troop: "步兵", img: "jl_jingang", hp: 280, speed: 132, dmg: 58, range: 112, h: 162, color: "#ffd24d" },
        { key: "luohan",  name: "阿賴部・羅漢卸", troop: "步兵", img: "jl_luohan",  hp: 255, speed: 144, dmg: 52, range: 106, h: 154, color: "#45f08b" },
        { key: "pusa",    name: "車離部・菩薩滅", troop: "步兵", img: "jl_pusa",    hp: 265, speed: 140, dmg: 56, range: 110, h: 156, color: "#ff8824" },
        { key: "leishen", name: "陀羅部・雷神疾", troop: "騎兵", img: "jl_leishen", hp: 215, speed: 280, dmg: 52, range: 112, h: 150, color: "#42ecff", isRush: true },
        { key: "guanyin", name: "沙也部・觀音亂", troop: "弓兵", img: "jl_guanyin", hp: 225, speed: 138, dmg: 48, range: 480, h: 154, color: "#ff72c6", isRanged: true, projColor: "#ff72c6" }
      ]
    }
  };

  const HERO_META = {
    wentian: { name: "南宮問天", portrait: "assets/portrait_wentian.png", maxHp: 1000, speedBonus: 0,  defaultWeapon: "tianjing" },
    xiedi:   { name: "玄天邪帝", portrait: "assets/portrait_xiedi.png",   maxHp: 1100, speedBonus: 20, defaultWeapon: "dual_xiedi" },
    yanwang: { name: "天地盟主・燕王", portrait: "assets/portrait_yanwang.png", maxHp: 1120, speedBonus: 14, defaultWeapon: "hupo" },
    luocha:  { name: "大羅剎宗宗主",   portrait: "assets/portrait_luocha.png",  maxHp: 1220, speedBonus: 8,  defaultWeapon: "shihun" },
    tiexin:  { name: "南宮鐵心",       portrait: "assets/portrait_tiexin.png",  maxHp: 1080, speedBonus: 26, defaultWeapon: "wuwang" },
    wuyong:  { name: "武勇",           portrait: "assets/portrait_wuyong.png",  maxHp: 1200, speedBonus: 14, defaultWeapon: "shihun" },
    taiping: { name: "南宮太平",       portrait: "assets/portrait_taiping.png", maxHp: 1180, speedBonus: 22, defaultWeapon: "tianjing" },
    haojie:  { name: "豪傑",           portrait: "assets/portrait_haojie.png",  maxHp: 1200, speedBonus: 24, defaultWeapon: "wusetianjing" },
    wenshi:    { name: "東方問世", portrait: "assets/portrait_wenshi.png",    maxHp: 1160, speedBonus: 22, defaultWeapon: "xiehuang" },
    shimin:    { name: "李世民",   portrait: "assets/portrait_shimin.png",    maxHp: 1240, speedBonus: 24, defaultWeapon: "wanlei" },
    xuangang:  { name: "楊玄感",   portrait: "assets/portrait_xuangang.png",  maxHp: 1180, speedBonus: 22, defaultWeapon: "diyulei" },
    chunfeng:  { name: "李淳風",   portrait: "assets/portrait_chunfeng.png",  maxHp: 1120, speedBonus: 26, defaultWeapon: "chunyang" },
    jiancheng: { name: "李建成",   portrait: "assets/portrait_jiancheng.png", maxHp: 1200, speedBonus: 18, defaultWeapon: "langya" },
    yangdi:    { name: "隋煬帝",   portrait: "assets/portrait_yangdi.png",    maxHp: 1260, speedBonus: 16, defaultWeapon: "taiyuan" }
  };

  // ================= 5. DOM 與選角狀態 =================
  const $ = (id) => document.getElementById(id);
  const screens = {
    title: $("screen-title"),
    hero: $("screen-select-hero"),
    weapon: $("screen-select-weapon"),
    stage: $("screen-stage"),
    battle: $("screen-battle")
  };
  const canvas = $("game-canvas");
  const ctx = canvas.getContext("2d");
  const miniCanvas = $("minimap-canvas");
  const miniCtx = miniCanvas.getContext("2d");

  const selection = {
    heroId: "wentian",    // "wentian" | "xiedi"
    weaponId: "tianjing", // "tianjing" | "shennong" | "dual_xiedi"
    stageId: "senluo"     // "senluo" | "baihuo"
  };

  const HERO_CATALOG = [
    {
      id: "wentian", name: "南宮問天", tag: "武林盟主", tagCls: "tag-gold", barCls: "",
      portrait: "assets/portrait_wentian.png",
      desc: "正氣凜然的南宮世家少主，攻守均衡，可選天神兵「天晶」或醫毒神兵「神農尺」。",
      stats: [["武力", 92], ["身法", 88], ["續戰", 94], ["破防", 90]],
      weapons: ["tianjing", "shennong"]
    },
    {
      id: "xiedi", name: "玄天邪帝", tag: "雙兵魔尊", tagCls: "tag-purple", barCls: "purple",
      portrait: "assets/portrait_xiedi.png",
      desc: "雙手同持「星宿劫＋疚瘋」，兼備減速與精神攻擊，獨享雙必殺技「斷風雲／滅紅塵」！",
      stats: [["武力", 97], ["身法", 95], ["控場", 98], ["爆發", 96]],
      weapons: ["dual_xiedi"]
    },
    {
      id: "yanwang", name: "天地盟主・燕王", tag: "霸氣盟主", tagCls: "tag-orange", barCls: "orange",
      portrait: "assets/portrait_yanwang.png",
      desc: "雄霸天下的盟主，可任選嗜血魔刀「虎魄（至尊功）」或聚怪神兵「十方俱滅（十方奇招）」。",
      stats: [["武力", 96], ["氣勁", 95], ["暴擊", 94], ["控場", 92]],
      weapons: ["hupo", "shifang"]
    },
    {
      id: "luocha", name: "大羅剎宗宗主", tag: "西域霸主", tagCls: "tag-violet", barCls: "violet",
      portrait: "assets/portrait_luocha.png",
      desc: "西域武林第一強者，揮舞變形魔兵「噬魂（長棍／三節棍）」，必殺「三界滅絕」橫掃全場！",
      stats: [["破壞", 99], ["距離", 97], ["氣槽", 96], ["體力", 98]],
      weapons: ["shihun"]
    },
    {
      id: "tiexin", name: "南宮鐵心", tag: "劍皇異魔", tagCls: "tag-magenta", barCls: "magenta",
      portrait: "assets/portrait_tiexin.png",
      desc: "異魔化的絕世劍手，手持魔劍「無妄」，極速無視格擋高暴擊，必殺「鋒芒傲世」！",
      stats: [["身法", 98], ["破防", 96], ["暴擊", 97], ["連斬", 95]],
      weapons: ["wuwang"]
    },
    {
      id: "wuyong", name: "武勇", tag: "超神戰將", tagCls: "tag-crimson", barCls: "crimson",
      portrait: "assets/portrait_wuyong.png",
      desc: "剛猛無匹的戰神，可自由切換「噬魂」、「超神兵恨魂（地脈・力限）」與烈焰魔刀「帝恨」！",
      stats: [["武力", 98], ["霸體", 96], ["範圍", 97], ["火傷", 94]],
      weapons: ["shihun", "henhun", "dihen"]
    },
    {
      id: "taiping", name: "南宮太平", tag: "天魔少主", tagCls: "tag-gold", barCls: "purple",
      portrait: "assets/portrait_taiping.png",
      desc: "集問天與邪帝之大成！可任選「天晶」、「星宿劫＋疚瘋雙持」或集十珠異能的「十全魔兵」！",
      stats: [["全能", 99], ["異能", 99], ["身法", 96], ["爆發", 98]],
      weapons: ["tianjing", "dual_xiedi", "shiquan"]
    },
    {
      id: "haojie", name: "豪傑", tag: "五色劍豪", tagCls: "tag-cyan", barCls: "",
      portrait: "assets/portrait_haojie.png",
      desc: "破繭重組、脫俗超凡的絕代劍豪，手持「五色天晶」，必殺「豪傑劍・英雄訣」萬兵匯聚！",
      stats: [["劍術", 98], ["身法", 97], ["晶能", 98], ["續戰", 95]],
      weapons: ["wusetianjing"]
    },
    {
      id: "wenshi", name: "東方問世", tag: "心劍傳人", tagCls: "tag-gold", barCls: "orange",
      portrait: "assets/portrait_wenshi.png",
      desc: "身負家傳絕學心劍與妖兵「邪皇」，吸雷吞電、呼風喚雨，必殺「心仁－劍皇訣」！",
      stats: [["劍氣", 99], ["雷電", 97], ["控場", 96], ["爆發", 98]],
      weapons: ["xiehuang"]
    },
    {
      id: "shimin", name: "李世民", tag: "真命天子", tagCls: "tag-gold", barCls: "orange",
      portrait: "assets/portrait_shimin.png",
      desc: "銀髮赤目、佛魔兼修的真命天子，手持「萬雷天劍」，必殺「如來神掌・金頂佛燈」！",
      stats: [["佛勁", 99], ["武力", 98], ["火傷", 97], ["續戰", 97]],
      weapons: ["wanlei"]
    },
    {
      id: "xuangang", name: "楊玄感", tag: "紫雷戰將", tagCls: "tag-purple", barCls: "purple",
      portrait: "assets/portrait_xuangang.png",
      desc: "悍霸橫蠻、遇強越強的霸王轉世，揮舞「地獄雷刀」，必殺「紫雷七擊・冬雷霹靂」！",
      stats: [["雷威", 98], ["暴擊", 97], ["破防", 96], ["控場", 95]],
      weapons: ["diyulei"]
    },
    {
      id: "chunfeng", name: "李淳風", tag: "純陽劍仙", tagCls: "tag-gold", barCls: "",
      portrait: "assets/portrait_chunfeng.png",
      desc: "身負玄天寶錄與「純陽寶劍」的道門奇才，必殺「四靈劍・鳳舞天翔」神鳳焚天！",
      stats: [["劍氣", 98], ["身法", 98], ["火鳳", 96], ["破防", 95]],
      weapons: ["chunyang"]
    },
    {
      id: "jiancheng", name: "李建成", tag: "天妖傳人", tagCls: "tag-green", barCls: "violet",
      portrait: "assets/portrait_jiancheng.png",
      desc: "霸道陰狠的天妖傳人，手持「狼牙妖棒」，必殺「天妖屠神法・妖鎖囚神」漩渦聚殺！",
      stats: [["妖力", 97], ["控場", 98], ["範圍", 96], ["破壞", 96]],
      weapons: ["langya"]
    },
    {
      id: "yangdi", name: "隋煬帝", tag: "大隋魔帝", tagCls: "tag-crimson", barCls: "crimson",
      portrait: "assets/portrait_yangdi.png",
      desc: "一念馴服「太淵魔刀」的狂傲霸主，龍氣環繞，必殺「天魔亂舞」群龍狂殺！",
      stats: [["霸氣", 99], ["龍威", 98], ["體力", 99], ["破壞", 98]],
      weapons: ["taiyuan"]
    }
  ];

  const WEAPON_CATALOG = {
    tianjing: {
      name: "天晶（聖劍）", tag: "天神兵", tagCls: "tag-cyan",
      img: "assets/weapon_tianjing.png",
      short: "高攻大範圍破防 ｜ 必殺：光耀眾生",
      desc: "正氣天神兵，高威力大範圍破防斬擊！必殺技「天晶劍訣・光耀眾生」持續 15 秒青金劍氣狂斬。",
      pills: [["⚔ 高威力破防", "pill-cyan"], ["⚡ 光耀眾生", "pill-gold"]]
    },
    shennong: {
      name: "神農尺", tag: "醫毒神兵", tagCls: "tag-green",
      img: "assets/weapon_shennong.png",
      short: "劇毒扣血＋命中回血＋主動回春 ｜ 必殺：逍遙無極",
      desc: "攻擊令敵人「劇毒」扣血並吸取回血，附專屬主動技「🌿神農回春」立即補 HP！必殺技「逍遙無極」。",
      pills: [["💚 補充HP＋主動回春", "pill-green"], ["☠ 劇毒持續扣血", "pill-poison"], ["☯ 逍遙無極", "pill-gold"]]
    },
    dual_xiedi: {
      name: "星宿劫（劍）＋ 疚瘋（刀）", tag: "雙持雙必殺", tagCls: "tag-purple",
      img: "assets/weapon_xingxiu.png", img2: "assets/weapon_jiufeng.png",
      short: "時滯減速 55%＋無視格擋精神攻擊 ｜ 雙必殺：斷風雲／滅紅塵",
      desc: "右手「星宿劫」令敵人移速與攻速減慢 55%；左手「疚瘋」無視格擋發動精神攻擊！集滿氣槽可二選一發動「紛紛擾擾斷風雲」或「蕭蕭殺殺滅紅塵」。",
      pills: [["⏳ 星宿劫減速", "pill-gold"], ["🌀 疚瘋精神攻擊", "pill-purple"], ["⚡ 雙必殺技", "pill-crimson"]]
    },
    hupo: {
      name: "虎魄（魔刀）", tag: "暴擊吸血", tagCls: "tag-orange",
      img: "assets/weapon_hupo.png",
      short: "暴擊增傷＋重擊吸血 ｜ 必殺：至尊功",
      desc: "30% 機率觸發虎魄暴擊增傷，重擊與連技吸取 HP！必殺技「至尊功」同時爆發純陰玄氣（冰藍）與烈陽剛氣（金紅）雙渦流狂斬 15 秒。",
      pills: [["💥 暴擊增傷＋吸血", "pill-orange"], ["🔥 至尊功（陰陽雙氣）", "pill-gold"]]
    },
    shifang: {
      name: "十方俱滅", tag: "乾坤聚怪", tagCls: "tag-teal",
      img: "assets/weapon_shifang.png",
      short: "重攻旋風牽引聚怪 ｜ 必殺：十方奇招",
      desc: "乾坤八卦氣場，重攻與連技捲起旋風牽引聚怪！必殺技「十方奇招」召喚青藍龍捲風並甩出高速旋轉十方俱滅 15 秒。",
      pills: [["🌪 旋風牽引聚怪", "pill-teal"], ["☯ 十方奇招", "pill-cyan"]]
    },
    shihun: {
      name: "噬魂（長棍／三節棍）", tag: "變形魔兵", tagCls: "tag-violet",
      img: "assets/weapon_shihun.png",
      short: "三節棍超長距離＋快速吸取無雙 ｜ 宗主：三界滅絕／武勇：一人之下",
      desc: "待機與輕攻為長棍，重攻與連技自動展開「三節棍」獲得超長距離甩擊並快速吸取無雙氣槽！大羅剎宗主必殺「三界滅絕」，武勇必殺「一人之下」。",
      pills: [["⛓ 三節棍超長距", "pill-purple"], ["⚡ 命中快吸無雙", "pill-green"], ["🌈 霸道專屬必殺", "pill-rainbow"]]
    },
    wuwang: {
      name: "無妄（魔劍）", tag: "破防暴擊", tagCls: "tag-magenta",
      img: "assets/weapon_wuwang.png",
      short: "極速無視格擋高暴擊 ｜ 必殺：鋒芒傲世",
      desc: "攻速極快、全攻擊無視格擋且具高暴擊！必殺技「鋒芒傲世」釋放紫白放射劍芒橫掃貫穿全場 15 秒。",
      pills: [["⚔ 無視格擋破防", "pill-purple"], ["✦ 鋒芒傲世", "pill-gold"]]
    },
    henhun: {
      name: "恨魂（超神兵巨鐮）", tag: "超神兵", tagCls: "tag-crimson",
      img: "assets/weapon_henhun.png",
      short: "超大範圍巨鐮破防 ｜ 必殺：地脈・力限",
      desc: "超神兵巨鐮擁有超大橫掃與重劈範圍！必殺技「地脈・力限」轟出七彩地脈渦流巨鑽貫穿敵陣 15 秒。",
      pills: [["🌀 超大範圍巨鐮", "pill-orange"], ["🌈 地脈・力限", "pill-rainbow"]]
    },
    dihen: {
      name: "帝恨（烈焰魔刀）", tag: "火燒異能", tagCls: "tag-orange",
      img: "assets/weapon_dihen.png",
      short: "全攻擊附帶🔥火燒灼燒扣血 ｜ 必殺：一人之下",
      desc: "烈焰魔刀，所有攻擊皆令敵人陷入「🔥火燒灼燒」持續扣血！必殺技「一人之下」爆發烈焰火柱與全場灼燒震波 15 秒。",
      pills: [["🔥 火燒灼燒扣血", "pill-orange"], ["💥 一人之下（烈焰）", "pill-gold"]]
    },
    shiquan: {
      name: "十全魔兵", tag: "十珠全異能", tagCls: "tag-violet",
      img: "assets/weapon_shiquan.png",
      short: "集十珠之力（毒／緩／燒／瘋全觸發） ｜ 必殺：魔無神",
      desc: "融匯十顆魔珠之能，攻擊無視格擋並隨機觸發劇毒、減速、灼燒與精神錯亂！必殺技「魔無神」引爆十彩魔珠連轟全場 15 秒。",
      pills: [["🔮 十珠全異常狀態", "pill-rainbow"], ["👁 魔無神", "pill-purple"]]
    },
    wusetianjing: {
      name: "五色天晶", tag: "五彩神兵", tagCls: "tag-cyan",
      img: "assets/weapon_wusetianjing.png",
      short: "五色晶能破防＋隨機減速／灼燒／回血 ｜ 必殺：豪傑劍・英雄訣",
      desc: "匯聚青、紫、紅、黃、藍五色晶石之威，攻擊無視格擋並觸發五色異能！必殺技「豪傑劍・英雄訣」捲起萬兵之氣狂嵐橫掃全場 15 秒。",
      pills: [["💎 五色晶能破防", "pill-rainbow"], ["⚔ 豪傑劍・英雄訣", "pill-gold"]]
    },
    xiehuang: {
      name: "邪皇（妖兵）", tag: "吸雷吞電", tagCls: "tag-gold",
      img: "assets/weapon_xiehuang.png",
      short: "吸雷吞電減速＋雷擊增傷 ｜ 必殺：心仁－劍皇訣",
      desc: "烏金煉製的絕世妖兵，能吸雷吞電、奪火捕風，攻擊附帶雷電減速與破防！必殺技「心仁－劍皇訣」引爆漫天金黃劍絲風暴 15 秒。",
      pills: [["⚡ 吸雷吞電減速", "pill-cyan"], ["✦ 心仁－劍皇訣", "pill-gold"]]
    },
    wanlei: {
      name: "萬雷天劍", tag: "天火雷劍", tagCls: "tag-crimson",
      img: "assets/weapon_wanlei.png",
      short: "萬雷天火灼燒＋暴擊破防 ｜ 必殺：如來神掌・金頂佛燈",
      desc: "天劍蘊藏萬雷天火，攻擊附帶火燒灼燒與高破防！必殺技「如來神掌・金頂佛燈」以神掌佛火全場灼燒並持續回血 15 秒。",
      pills: [["🔥 萬雷天火灼燒", "pill-orange"], ["🪷 金頂佛燈", "pill-gold"]]
    },
    diyulei: {
      name: "地獄雷刀", tag: "紫雷魔刀", tagCls: "tag-purple",
      img: "assets/weapon_diyulei.png",
      short: "紫雷麻痺減速＋破防暴擊 ｜ 必殺：紫雷七擊・冬雷霹靂",
      desc: "狂砍暴斬、無堅不摧的雷刀，攻擊附帶紫雷減速與破防！必殺技「紫雷七擊・冬雷霹靂」轟出螺旋紫雷巨鑽貫穿全場 15 秒。",
      pills: [["⚡ 紫雷麻痺減速", "pill-purple"], ["🌀 冬雷霹靂", "pill-cyan"]]
    },
    chunyang: {
      name: "純陽寶劍", tag: "道門神劍", tagCls: "tag-gold",
      img: "assets/weapon_chunyang.png",
      short: "純陽破邪灼燒＋高速連斬 ｜ 必殺：四靈劍・鳳舞天翔",
      desc: "斬妖辟邪的鎮教寶劍，攻擊附帶純陽灼燒與無視格擋！必殺技「四靈劍・鳳舞天翔」召喚金色神鳳連射四道金焰劍氣 15 秒。",
      pills: [["🔥 純陽破邪灼燒", "pill-gold"], ["🦅 鳳舞天翔", "pill-orange"]]
    },
    langya: {
      name: "狼牙妖棒", tag: "天妖妖兵", tagCls: "tag-green",
      img: "assets/weapon_langya.png",
      short: "妖氣聚怪＋精神錯亂 ｜ 必殺：天妖屠神法・妖鎖囚神",
      desc: "急轉扯動妖魔二氣，重攻與連技捲起漩渦聚怪並施加精神錯亂！必殺技「天妖屠神法・妖鎖囚神」漩渦洪流切割全場 15 秒。",
      pills: [["🌪 妖魔漩渦聚怪", "pill-green"], ["⛓ 妖鎖囚神", "pill-purple"]]
    },
    taiyuan: {
      name: "太淵魔刀", tag: "魔龍巨刀", tagCls: "tag-crimson",
      img: "assets/weapon_taiyuan.png",
      short: "超廣龍氣橫掃＋灼燒吸血 ｜ 必殺：天魔亂舞",
      desc: "刃身龍氣環繞的凶悍巨刀，攻擊範圍極廣並附帶灼燒與重擊吸血！必殺技「天魔亂舞」召喚群龍與藍白刀氣漫天狂殺 15 秒。",
      pills: [["🐉 龍氣廣域吸血", "pill-crimson"], ["🔥 天魔亂舞", "pill-gold"]]
    }
  };

  const STAGE_LIST_META = [
    {
      id: "senluo", name: "森羅絕域", diff: "第一關", diffCls: "",
      img: "assets/bg_senluo.jpg",
      lore: "陰森地下魔窟，天魔星使「凶閻王」率喜怒無常與八大妖兵把守五大據點。",
      bossTxt: "凶閻王（狼牙棒地面戰・3500 HP）",
      armyTxt: "喜怒無常・黑寡婦・虎妖・鷹妖・穿山甲妖・蜈蚣妖・獅魚妖"
    },
    {
      id: "baihuo", name: "拜火山莊", diff: "第二關・煉獄", diffCls: "fire",
      img: "assets/bg_baihuo.jpg",
      lore: "熔岩滾滾的火山魔城，天尊使「炎神」坐鎮烈焰聖壇，拜火教惡將四面圍殺！",
      bossTxt: "炎神（巨型鐮刀・焚天烈焰・4200 HP）",
      armyTxt: "毒紫微・惡貪狼・妖天空・凶破軍・辣天魁・陰驛馬・狠陀羅"
    },
    {
      id: "manhuang", name: "蠻荒", diff: "第三關・異域", diffCls: "wild",
      img: "assets/bg_manhuang.jpg",
      lore: "原始巨木叢林與古老祭壇，手持虎魄重光的霸主「牛郎」率八大獸人部落大軍鎮守！",
      bossTxt: "牛郎（虎魄重光・天地稱皇・4800 HP）",
      armyTxt: "剛拳獅王・巨臂猩王・尖角牛・獠牙鱷・銳眼鷹・巫毒祭師・涎毒蛙"
    },
    {
      id: "tiandimeng", name: "天地盟總壇", diff: "第四關・要塞", diffCls: "fortress",
      img: "assets/bg_tiandimeng.jpg",
      lore: "背海環山、關卡重重的巨大要塞！金甲天神「天地盟主」坐鎮霸殿，內務府兩司四部高手雲集。",
      bossTxt: "天地盟主（雷火金甲霸體・5400 HP）",
      armyTxt: "蓋世太保・金甲近衛・鐵面判官・飛馬密尉・雪總管・藥石靈"
    },
    {
      id: "yaomeng", name: "妖盟總壇", diff: "第五關・邪域", diffCls: "demon",
      img: "assets/bg_yaomeng.jpg",
      lore: "陰山絕域雷電交加，中原第一邪惡組織聖盟總壇，蓋世無敵「九千歲」率雙后三公四帥把守！",
      bossTxt: "妖盟盟主・九千歲（紫龍雷邪劍・6000 HP）",
      armyTxt: "九烈神君・滅絕公・虎垣公・舞陰公・東聖妖后・黑心老妖"
    },
    {
      id: "tianbigao", name: "樂域天比高", diff: "第六關・終極", diffCls: "immortal",
      img: "assets/bg_tianbigao.jpg",
      lore: "三面環海的千丈孤峰仙境，神祕至尊「快活神仙」坐鎮雲海絕頂，日月門神與梅谷怪傑鎮守山門！",
      bossTxt: "快活神仙（無上仙氣御風・6600 HP）",
      armyTxt: "日門神・月門神・梅谷大俊・梅谷飛俊・樂域奇士・梅谷冰俊"
    },
    {
      id: "jilesi", name: "極樂寺", diff: "第七關・極樂", diffCls: "buddha",
      img: "assets/bg_jilesi.jpg",
      lore: "大唐開國後重建的宏偉佛殿，修為最接近佛的凡人「摩訶葉」坐鎮巨像大殿，座下五部眾全力護法！",
      bossTxt: "摩訶葉（六神訣・如來破・7200 HP）",
      armyTxt: "法刑部金剛解・阿賴部羅漢卸・車離部菩薩滅・陀羅部雷神疾・沙也部觀音亂"
    }
  ];

  function renderHeroStepUI() {
    const listEl = $("hero-list-container");
    const curHero = HERO_CATALOG.find((h) => h.id === selection.heroId) || HERO_CATALOG[0];
    selection.heroId = curHero.id;
    if (!curHero.weapons.includes(selection.weaponId)) {
      selection.weaponId = curHero.weapons[0];
    }

    listEl.innerHTML = "";
    HERO_CATALOG.forEach((h) => {
      const item = document.createElement("div");
      item.className = "wizard-item" + (h.id === selection.heroId ? " selected" : "");
      const barsHtml = h.stats.map(([lbl, val]) =>
        `<div class="stat-line"><span>${lbl}</span><div class="bar ${h.barCls}"><i style="width:${val}%"></i></div></div>`
      ).join("");
      item.innerHTML = `
        <div class="wizard-item-top">
          <span class="wizard-item-name">${h.name}</span>
          <span class="${h.tagCls}">${h.tag}</span>
        </div>
        <div class="stat-bars">${barsHtml}</div>
      `;
      item.addEventListener("click", () => {
        selection.heroId = h.id;
        if (!h.weapons.includes(selection.weaponId)) selection.weaponId = h.weapons[0];
        updateSelectionUI();
      });
      listEl.appendChild(item);
    });

    $("hero-preview-img").src = curHero.portrait;
    $("hero-preview-name").textContent = curHero.name;
    const tagEl = $("hero-preview-tag");
    tagEl.textContent = curHero.tag;
    tagEl.className = curHero.tagCls;
    $("hero-preview-desc").textContent = curHero.desc;
    $("hero-preview-weapons").innerHTML = curHero.weapons
      .map((wid) => `<span class="pill-gold">⚔ ${(WEAPON_CATALOG[wid] || {}).name || wid}</span>`)
      .join("");
  }

  function renderWeaponStepUI() {
    const curHero = HERO_CATALOG.find((h) => h.id === selection.heroId) || HERO_CATALOG[0];
    if (!curHero.weapons.includes(selection.weaponId)) {
      selection.weaponId = curHero.weapons[0];
    }
    $("weapon-screen-title").textContent = `選擇神兵（${curHero.name}可用）`;

    const listEl = $("weapon-list-container");
    listEl.innerHTML = "";
    curHero.weapons.forEach((wid) => {
      const w = WEAPON_CATALOG[wid];
      if (!w) return;
      const item = document.createElement("div");
      item.className = "wizard-item" + (wid === selection.weaponId ? " selected" : "");
      let shortTxt = w.short;
      if (wid === "shihun") {
        shortTxt = curHero.id === "wuyong"
          ? "長棍／三節棍變形＋快吸無雙 ｜ 必殺：一人之下"
          : "長棍／三節棍變形＋快吸無雙 ｜ 必殺：三界滅絕";
      }
      item.innerHTML = `
        <div class="wizard-item-top">
          <span class="wizard-item-name">${w.name}</span>
          <span class="${w.tagCls}">${w.tag}</span>
        </div>
        <div class="wizard-item-sub">${shortTxt}</div>
      `;
      item.addEventListener("click", () => {
        selection.weaponId = wid;
        renderWeaponStepUI();
      });
      listEl.appendChild(item);
    });

    const curW = WEAPON_CATALOG[selection.weaponId] || WEAPON_CATALOG.tianjing;
    const img1 = $("weapon-preview-img");
    const img2 = $("weapon-preview-img2");
    img1.src = curW.img;
    if (curW.img2) {
      img2.src = curW.img2;
      img2.classList.remove("hidden");
      img1.classList.remove("single-weapon");
    } else {
      img2.classList.add("hidden");
      img1.classList.add("single-weapon");
    }
    $("weapon-preview-name").textContent = curW.name;
    const wTag = $("weapon-preview-tag");
    wTag.textContent = curW.tag;
    wTag.className = curW.tagCls;
    $("weapon-preview-desc").textContent = curW.desc;
    $("weapon-preview-tags").innerHTML = curW.pills
      .map(([txt, cls]) => `<span class="${cls}">${txt}</span>`)
      .join("");
  }

  function renderStageStepUI() {
    const listEl = $("stage-list-container");
    const curS = STAGE_LIST_META.find((s) => s.id === selection.stageId) || STAGE_LIST_META[0];
    selection.stageId = curS.id;

    listEl.innerHTML = "";
    STAGE_LIST_META.forEach((s) => {
      const item = document.createElement("div");
      item.className = "wizard-item" + (s.id === selection.stageId ? " selected" : "");
      item.innerHTML = `
        <div class="wizard-item-top">
          <span class="wizard-item-name">${s.name}</span>
          <span class="stage-diff ${s.diffCls}">${s.diff}</span>
        </div>
        <div class="wizard-item-sub">領主 Boss：${s.bossTxt}</div>
      `;
      item.addEventListener("click", () => {
        selection.stageId = s.id;
        renderStageStepUI();
      });
      listEl.appendChild(item);
    });

    $("stage-preview-img").src = curS.img;
    $("stage-preview-name").textContent = curS.name;
    const dEl = $("stage-preview-diff");
    dEl.textContent = curS.diff;
    dEl.className = `stage-diff ${curS.diffCls}`;
    $("stage-preview-lore").textContent = curS.lore;
    $("stage-preview-meta").innerHTML = `
      <span><strong>領主 Boss：</strong>${curS.bossTxt}</span>
      <span><strong>守軍配置：</strong>${curS.armyTxt}</span>
    `;
    $("btn-launch-battle").textContent = `⚔ 踏入${curS.name}・開戰！`;
    $("stage-menu-bg").style.backgroundImage = `url("${curS.img}")`;
  }

  function updateSelectionUI() {
    renderHeroStepUI();
    renderWeaponStepUI();
    renderStageStepUI();
  }

  // ================= 6. 響應式縮放系統 =================
  let gameRunning = false;
  let gamePaused = false;
  let rafId = null;
  let lastTime = 0;
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let autoZoom = 1.0;
  let userZoomMult = 1.0;
  let currentZoom = 1.0;

  function computeAutoZoom() {
    const hRatio = viewH / 760;
    const wRatio = viewW / 1320;
    autoZoom = Math.max(0.38, Math.min(1.0, Math.min(hRatio, wRatio)));
    updateZoomLabel();
  }

  function getTargetZoom() {
    let bossPullOut = 1.0;
    if (state.hero && state.boss && state.boss.active && state.boss.state !== "ko") {
      const dist = Math.hypot(state.boss.x - state.hero.x, state.boss.y - state.hero.y);
      if (dist < 760) bossPullOut = 0.88;
    }
    return Math.max(0.30, Math.min(1.30, autoZoom * userZoomMult * bossPullOut));
  }

  function updateZoomLabel() {
    const lbl = $("zoom-lbl");
    if (!lbl) return;
    lbl.textContent = Math.abs(userZoomMult - 1.0) < 0.03 ? "自動" : `${Math.round(userZoomMult * 100)}%`;
  }

  function adjustUserZoom(delta) {
    userZoomMult = Math.max(0.65, Math.min(1.35, Math.round((userZoomMult + delta) * 100) / 100));
    updateZoomLabel();
    if (state.hero) {
      addFloat(state.hero.x, state.hero.y - 135 - state.hero.z, `視野縮放：${Math.round(autoZoom * userZoomMult * 100)}%`, "#6ef4ff", true);
    }
  }

  function resetUserZoom() {
    userZoomMult = 1.0;
    updateZoomLabel();
    if (state.hero) {
      addFloat(state.hero.x, state.hero.y - 135 - state.hero.z, `恢復自動廣角 (${Math.round(autoZoom * 100)}%)`, "#ffe066", true);
    }
  }

  // ================= 7. 遊戲狀態 =================
  const state = {
    stageId: "senluo",
    heroId: "wentian",
    weaponId: "tianjing",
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
    heroProjectiles: [], // 玄天邪帝「蕭蕭殺殺滅紅塵」御兵飛劍/飛刀
    effects: [],
    floats: [],
    pillars: [],
    torches: []
  };

  function getStageCfg() {
    return STAGE_CONFIGS[state.stageId] || STAGE_CONFIGS.senluo;
  }

  function createHero(saved = null) {
    const meta = HERO_META[state.heroId] || HERO_META.wentian;
    const maxHp = state.weaponId === "shennong" ? 1050 : meta.maxHp;
    return {
      x: saved ? saved.x : 380,
      y: saved ? saved.y : 1040,
      z: 0,
      vz: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      hp: saved ? Math.min(maxHp, saved.hp) : maxHp,
      maxHp,
      musou: saved ? saved.musou : 70, // 開局 70% 方便快速體驗新必殺技
      maxMusou: 100,
      musouActiveTimer: 0,
      musouType: 1, // 1=天晶/逍遙無極/斷風雲, 2=滅紅塵
      musouTickTimer: 0,
      musouHealTick: 0,
      shennongHealCd: 0, // 神農尺主動回春技能冷卻
      jumpsUsed: 0,
      maxJumps: 2,
      holdDirTimer: 0,
      sprinting: false,
      guarding: false,
      state: "idle",
      stateTimer: 0,
      attackHitSet: new Set(),
      comboStep: 0,
      comboWindow: 0,
      invulnTimer: 0,
      afterimages: []
    };
  }

  function createBoss(saved = null) {
    const bCfg = getStageCfg().boss;
    return {
      x: saved ? saved.x : 2820,
      y: saved ? saved.y : 430,
      z: 0,
      facing: -1,
      hp: saved ? saved.hp : bCfg.maxHp,
      maxHp: bCfg.maxHp,
      active: saved ? saved.active : false,
      phase2: saved ? saved.phase2 : false,
      state: "idle",
      stateTimer: 0,
      aiCooldown: 1.2,
      hitDone: false,
      telegraph: null,
      flashTimer: 0,
      // 負面狀態（劇毒、時滯減速、精神錯亂）
      poisonTimer: 0,
      poisonTick: 0,
      burnTimer: 0,
      burnTick: 0,
      slowTimer: 0,
      psychicTimer: 0,
      psychicTick: 0
    };
  }

  function generateEnvironmentProps() {
    const pillars = [
      { x: 260,  y: 860,  r: 42, h: 150 },
      { x: 640,  y: 520,  r: 44, h: 165 },
      { x: 960,  y: 300,  r: 44, h: 165 },
      { x: 1180, y: 1060, r: 42, h: 140 },
      { x: 1420, y: 620,  r: 44, h: 155 },
      { x: 1780, y: 840,  r: 44, h: 155 },
      { x: 2150, y: 980,  r: 46, h: 165 },
      { x: 2540, y: 540,  r: 48, h: 180 },
      { x: 2980, y: 310,  r: 48, h: 180 }
    ];
    const torches = [
      { x: 480,  y: 940 },
      { x: 760,  y: 260 },
      { x: 1520, y: 660 },
      { x: 1680, y: 660 },
      { x: 2180, y: 1220 },
      { x: 2640, y: 340 },
      { x: 2920, y: 340 }
    ];
    return { pillars, torches };
  }

  function spawnEnemy(typeDef, x, y) {
    state.enemies.push({
      id: Math.random().toString(36).slice(2),
      def: typeDef,
      x: Math.max(90, Math.min(WORLD_W - 90, x)),
      y: Math.max(170, Math.min(WORLD_D - 80, y)),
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
      deathTimer: 0,
      // 武器異常狀態
      poisonTimer: 0,
      poisonTick: 0,
      burnTimer: 0,
      burnTick: 0,
      slowTimer: 0,
      psychicTimer: 0,
      psychicTick: 0,
      wanderAng: Math.random() * Math.PI * 2
    });
  }

  function populateInitialSquads() {
    state.enemies = [];
    const enemyPool = getStageCfg().enemies;
    const squadCenters = [
      { x: 760,  y: 960,  count: 7 },
      { x: 820,  y: 420,  count: 8 },
      { x: 1560, y: 740,  count: 9 },
      { x: 2180, y: 1080, count: 8 },
      { x: 2560, y: 520,  count: 6 }
    ];
    squadCenters.forEach((sq) => {
      for (let i = 0; i < sq.count; i++) {
        const def = enemyPool[Math.floor(Math.random() * enemyPool.length)];
        const ang = (Math.PI * 2 * i) / sq.count + Math.random() * 0.4;
        const dist = 60 + Math.random() * 210;
        spawnEnemy(def, sq.x + Math.cos(ang) * dist, sq.y + Math.sin(ang) * dist * 0.7);
      }
    });
  }

  // ================= 8. 輸入系統（多點觸控＋鍵盤） =================
  const input = {
    joyX: 0,
    joyY: 0,
    joyActive: false,
    keys: new Set(),
    guardHeld: false
  };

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

  window.addEventListener("keydown", (e) => {
    if (!gameRunning) return;
    const k = e.key.toLowerCase();
    if (k === "p" || k === "escape") { togglePause(); return; }
    if (gamePaused) return;
    if (!e.repeat) {
      if (k === "j" || k === "z") handleActionDown("light");
      if (k === "k" || k === "x") handleActionDown("heavy");
      if (k === "l" || k === "c") handleActionDown("guard");
      if (k === " ") { e.preventDefault(); handleActionDown("jump"); }
      if (k === "u" || k === "q") handleActionDown("musou1");
      if (k === "i" || k === "e") {
        if (state.heroId === "xiedi") handleActionDown("musou2");
        else if (state.weaponId === "shennong") useShennongHeal();
      }
      if (k === "h") useHealItem();
      if (k === "-" || k === "_") adjustUserZoom(-0.12);
      if (k === "=" || k === "+") adjustUserZoom(0.12);
      if (k === "0") resetUserZoom();
      if (k === "f") FullscreenMgr.toggle();
    }
    input.keys.add(k);
  });

  window.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    input.keys.delete(k);
    if (k === "l" || k === "c") handleActionUp("guard");
  });

  // ================= 9. 主角戰鬥動作與神兵異能 =================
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
          spawnRingEffect(h.x, h.y, h.z, state.heroId === "xiedi" ? "#ffd966" : "#38e8ff", 72);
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
      return;
    }

    if (action === "musou1" || action === "musou2") {
      const mType = (action === "musou2" && state.weaponId === "dual_xiedi") ? 2 : 1;
      if (h.musou >= h.maxMusou && h.musouActiveTimer <= 0) {
        activateMusou(mType);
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
      h.comboStep = h.comboWindow > 0 ? Math.min(2, h.comboStep + 1) : 1;
      h.comboWindow = 0.85;
      SFX.slash();
      const arcColor = ({
        dual_xiedi: "#ffd24d", shennong: "#45f08b", hupo: "#ff8826", shifang: "#5cf2e8",
        shihun: "#b86bff", wuwang: "#f266ff", henhun: "#ff5224", dihen: "#ff5224",
        shiquan: "#c952ff", wusetianjing: "#45f0ff", xiehuang: "#ffd94d",
        wanlei: "#ff5233", diyulei: "#c966ff", chunyang: "#ffe066", langya: "#45f08b", taiyuan: "#ff3b4d"
      })[state.weaponId] || "#42ecff";
      spawnSlashArc(h.x + h.facing * 55, h.y, h.z + 55, h.facing, 118, arcColor, 0.18);
      updateComboHint();
      return;
    }

    if (action === "heavy") {
      if (h.state === "heavy" || h.state === "combo") return;
      h.guarding = false;
      h.attackHitSet.clear();
      if (h.comboWindow > 0 && h.comboStep >= 2) {
        h.state = "combo";
        h.stateTimer = 0.44;
        h.comboStep = 0;
        h.comboWindow = 0;
        h.vx = h.facing * 420;
        SFX.combo();
        triggerShake(0.22, 9);
        if (state.weaponId === "dual_xiedi") {
          spawnSlashArc(h.x + h.facing * 85, h.y, h.z + 60, h.facing, 195, "#ffd966", 0.34);
          spawnSlashArc(h.x + h.facing * 85, h.y, h.z + 55, h.facing, 165, "#d946ff", 0.34);
          spawnRingEffect(h.x + h.facing * 75, h.y, 0, "#d946ff", 175);
          addFloat(h.x, h.y - 155 - h.z, "★ 星宿疚瘋・雙絕斬！", "#f0a6ff", true);
        } else if (state.weaponId === "shennong") {
          spawnSlashArc(h.x + h.facing * 85, h.y, h.z + 60, h.facing, 185, "#45f08b", 0.34);
          spawnRingEffect(h.x + h.facing * 70, h.y, 0, "#9bff41", 175);
          addFloat(h.x, h.y - 155 - h.z, "★ 神農百草・劇毒震！", "#7dffb0", true);
        } else if (state.weaponId === "hupo") {
          spawnSlashArc(h.x + h.facing * 90, h.y, h.z + 60, h.facing, 200, "#ff7b24", 0.34);
          spawnRingEffect(h.x + h.facing * 75, h.y, 0, "#38e8ff", 165);
          addFloat(h.x, h.y - 155 - h.z, "★ 虎魄・吞天裂地斬！", "#ffad57", true);
        } else if (state.weaponId === "shifang") {
          spawnSlashArc(h.x + h.facing * 90, h.y, h.z + 60, h.facing, 200, "#5cf2e8", 0.36);
          spawnRingEffect(h.x + h.facing * 85, h.y, 0, "#79f7ee", 195);
          addFloat(h.x, h.y - 155 - h.z, "★ 乾坤八卦・旋風聚煞！", "#84fff5", true);
        } else if (state.heroId === "wuyong" && (state.weaponId === "shihun" || state.weaponId === "dihen")) {
          h.musouTickTimer = 0.23;
          SFX.heavy();
          const isFire = state.weaponId === "dihen";
          spawnRingEffect(h.x, h.y, 20 + h.z, isFire ? "#ff4518" : "#ff5233", 295);
          spawnRingEffect(h.x, h.y, 45 + h.z, "#ffd94d", 220);
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 300) {
              if (isFire) applyBurn(e, 6.0);
              damageEnemy(e, isFire ? 62 : 58, dx >= 0 ? 1 : -1, true);
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 315) {
              if (isFire) applyBurn(state.boss, 6.0);
              damageBoss(74, dx >= 0 ? 1 : -1, true);
            }
          }
        } else if (state.weaponId === "henhun") {
          h.musouTickTimer = 0.24;
          SFX.heavy();
          const cols = ["#38e8ff", "#ffd966", "#ff5c24", "#45f08b", "#b56bff"];
          spawnRingEffect(h.x + h.facing * 70, h.y, 30 + h.z, cols[Math.floor(Math.random() * cols.length)], 260);
          const ang = h.facing > 0 ? 0 : Math.PI;
          state.heroProjectiles.push({
            x: h.x + h.facing * 45, y: h.y + (Math.random() - 0.5) * 45, z: 58 + h.z,
            vx: Math.cos(ang) * 760, vy: (Math.random() - 0.5) * 140,
            ang, kind: "rainbow_beam", color: cols[Math.floor(performance.now() / 100) % cols.length],
            dmg: 82, life: 0.95, hitSet: new Set()
          });
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.2;
            if (Math.hypot(dx, dy) < 290) damageEnemy(e, 58, dx >= 0 ? 1 : -1, true);
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.2;
            if (Math.hypot(dx, dy) < 310) damageBoss(72, dx >= 0 ? 1 : -1, true);
          }
        } else if (state.weaponId === "wuwang") {
          h.musouTickTimer = 0.20;
          SFX.slash();
          spawnRingEffect(h.x, h.y, 40 + h.z, "#f266ff", 260);
          const baseAng = h.facing > 0 ? 0 : Math.PI;
          [-0.36, 0, 0.36].forEach((off) => {
            const ang = baseAng + off + (Math.random() - 0.5) * 0.1;
            state.heroProjectiles.push({
              x: h.x + h.facing * 26, y: h.y, z: 60 + h.z,
              vx: Math.cos(ang) * 860, vy: Math.sin(ang) * 620,
              ang, kind: "rainbow_beam", color: Math.random() < 0.5 ? "#f266ff" : "#ffffff",
              dmg: 68, life: 0.85, hitSet: new Set()
            });
          });
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 275) damageEnemy(e, 56, dx >= 0 ? 1 : -1, true, { source: "psychic" });
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 295) damageBoss(68, dx >= 0 ? 1 : -1, true, { source: "psychic" });
          }
        } else if (state.weaponId === "shiquan") {
          h.musouTickTimer = 0.22;
          SFX.psychic();
          const orbCols = ["#ff4d6d", "#ff9933", "#ffe066", "#45f08b", "#38e8ff", "#a633ff"];
          spawnRingEffect(h.x, h.y, 30 + h.z, "#a633ff", 290);
          for (let k = 0; k < 2; k++) {
            const ang = (performance.now() * 0.012 + k * Math.PI) % (Math.PI * 2);
            state.heroProjectiles.push({
              x: h.x, y: h.y, z: 62 + h.z,
              vx: Math.cos(ang) * 680, vy: Math.sin(ang) * 480,
              ang, kind: "demon_orb", color: orbCols[Math.floor(Math.random() * orbCols.length)],
              dmg: 70, life: 1.05, hitSet: new Set()
            });
          }
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 290) {
              applyBurn(e, 4.5); applySlow(e, 4.0);
              damageEnemy(e, 58, dx >= 0 ? 1 : -1, true, { source: "psychic" });
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 310) {
              applyBurn(state.boss, 4.5); applySlow(state.boss, 4.0);
              damageBoss(72, dx >= 0 ? 1 : -1, true, { source: "psychic" });
            }
          }
        } else if (state.weaponId === "wusetianjing") {
          // 豪傑 × 五色天晶必殺：豪傑劍・英雄訣（萬兵五彩狂嵐＋回血）
          h.musouTickTimer = 0.22;
          SFX.slash();
          const cols = ["#ff5252", "#ffd966", "#45f08b", "#38e8ff", "#c952ff"];
          const col = cols[Math.floor(Math.random() * cols.length)];
          spawnRingEffect(h.x, h.y, 30 + h.z, col, 295);
          spawnSlashArc(h.x + (Math.random() < 0.5 ? 60 : -60), h.y, 60 + h.z, Math.random() < 0.5 ? 1 : -1, 230, col, 0.22);
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 305) {
              damageEnemy(e, 62, dx >= 0 ? 1 : -1, true, { source: "psychic" });
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 320) damageBoss(76, dx >= 0 ? 1 : -1, true, { source: "psychic" });
          }
          if (h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + 12);
        } else if (state.weaponId === "xiehuang") {
          // 東方問世 × 邪皇必殺：心仁－劍皇訣（漫天金黃劍絲風暴＋雷電減速）
          h.musouTickTimer = 0.20;
          SFX.slash();
          spawnRingEffect(h.x, h.y, 40 + h.z, "#ffe066", 290);
          for (let k = 0; k < 3; k++) {
            const ang = (performance.now() * 0.011 + k * (Math.PI * 2 / 3)) % (Math.PI * 2);
            state.heroProjectiles.push({
              x: h.x, y: h.y, z: 64 + h.z,
              vx: Math.cos(ang) * 820, vy: Math.sin(ang) * 580,
              ang, kind: "rainbow_beam", color: k % 2 === 0 ? "#ffe066" : "#6ef4ff",
              dmg: 72, life: 0.95, hitSet: new Set()
            });
          }
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 300) {
              applySlow(e, 5.0);
              damageEnemy(e, 60, dx >= 0 ? 1 : -1, true, { source: "psychic" });
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 315) {
              applySlow(state.boss, 5.0);
              damageBoss(74, dx >= 0 ? 1 : -1, true, { source: "psychic" });
            }
          }
        } else if (state.weaponId === "wanlei") {
          h.musouTickTimer = 0.22;
          SFX.heavy();
          spawnRingEffect(h.x, h.y, 25 + h.z, Math.random() < 0.5 ? "#ff5224" : "#ffe066", 310);
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 310) {
              applyBurn(e, 6.0);
              damageEnemy(e, 64, dx >= 0 ? 1 : -1, true, { source: "psychic" });
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 325) { applyBurn(state.boss, 6.0); damageBoss(78, dx >= 0 ? 1 : -1, true, { source: "psychic" }); }
          }
          if (h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + 16);
        } else if (state.weaponId === "diyulei") {
          h.musouTickTimer = 0.20;
          SFX.heavy();
          spawnRingEffect(h.x, h.y, 30 + h.z, "#c966ff", 285);
          const ang = h.facing > 0 ? 0 : Math.PI;
          state.heroProjectiles.push({
            x: h.x + h.facing * 42, y: h.y + (Math.random() - 0.5) * 40, z: 60 + h.z,
            vx: Math.cos(ang) * 880, vy: (Math.random() - 0.5) * 120,
            ang, kind: "rainbow_beam", color: Math.random() < 0.5 ? "#c966ff" : "#ffffff",
            dmg: 80, life: 0.9, hitSet: new Set()
          });
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 295) { applySlow(e, 5.0); damageEnemy(e, 60, dx >= 0 ? 1 : -1, true, { source: "psychic" }); }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 310) { applySlow(state.boss, 5.0); damageBoss(74, dx >= 0 ? 1 : -1, true, { source: "psychic" }); }
          }
        } else if (state.weaponId === "chunyang") {
          h.musouTickTimer = 0.21;
          SFX.slash();
          spawnRingEffect(h.x, h.y, 35 + h.z, "#ffe066", 290);
          const baseAng = h.facing > 0 ? 0 : Math.PI;
          [-0.3, -0.1, 0.1, 0.3].forEach((off) => {
            const ang = baseAng + off;
            state.heroProjectiles.push({
              x: h.x + h.facing * 26, y: h.y, z: 62 + h.z,
              vx: Math.cos(ang) * 840, vy: Math.sin(ang) * 560,
              ang, kind: "rainbow_beam", color: Math.random() < 0.5 ? "#ffe066" : "#ff8824",
              dmg: 68, life: 0.9, hitSet: new Set()
            });
          });
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 290) { applyBurn(e, 5.0); damageEnemy(e, 58, dx >= 0 ? 1 : -1, true, { source: "psychic" }); }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 305) { applyBurn(state.boss, 5.0); damageBoss(72, dx >= 0 ? 1 : -1, true, { source: "psychic" }); }
          }
        } else if (state.weaponId === "langya") {
          h.musouTickTimer = 0.23;
          SFX.psychic();
          spawnRingEffect(h.x, h.y, 25 + h.z, Math.random() < 0.5 ? "#45f08b" : "#c966ff", 315);
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.2;
            if (Math.hypot(dx, dy) < 335) {
              e.x += (h.x - e.x) * 0.18;
              e.y += (h.y - e.y) * 0.18;
              applyPsychic(e, 4.5);
              damageEnemy(e, 60, dx >= 0 ? 1 : -1, true, { source: "psychic" });
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.2;
            if (Math.hypot(dx, dy) < 320) { applyPsychic(state.boss, 4.5); damageBoss(74, dx >= 0 ? 1 : -1, true, { source: "psychic" }); }
          }
        } else if (state.weaponId === "taiyuan") {
          h.musouTickTimer = 0.21;
          SFX.heavy();
          spawnRingEffect(h.x, h.y, 25 + h.z, Math.random() < 0.5 ? "#ff3b4d" : "#6ef4ff", 305);
          for (let k = 0; k < 2; k++) {
            const ang = (performance.now() * 0.013 + k * Math.PI) % (Math.PI * 2);
            state.heroProjectiles.push({
              x: h.x, y: h.y, z: 60 + h.z,
              vx: Math.cos(ang) * 780, vy: Math.sin(ang) * 540,
              ang, kind: "rainbow_beam", color: k === 0 ? "#ff3b4d" : "#6ef4ff",
              dmg: 74, life: 0.95, hitSet: new Set()
            });
          }
          let hitAny = false;
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 305) { hitAny = true; applyBurn(e, 5.0); damageEnemy(e, 64, dx >= 0 ? 1 : -1, true); }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 320) { hitAny = true; applyBurn(state.boss, 5.0); damageBoss(78, dx >= 0 ? 1 : -1, true); }
          }
          if (hitAny && h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + 14);
        } else if (state.weaponId === "shihun") {
          spawnSlashArc(h.x + h.facing * 115, h.y, h.z + 60, h.facing, 245, "#b86bff", 0.36);
          spawnRingEffect(h.x + h.facing * 105, h.y, 0, "#45f08b", 205);
          addFloat(h.x, h.y - 155 - h.z, "★ 噬魂三節・狂瀾掃蕩！", "#e0b3ff", true);
        } else if (state.weaponId === "wuwang") {
          spawnSlashArc(h.x + h.facing * 95, h.y, h.z + 60, h.facing, 210, "#f266ff", 0.34);
          spawnRingEffect(h.x + h.facing * 85, h.y, 20, "#ffffff", 180);
          addFloat(h.x, h.y - 155 - h.z, "★ 無妄・破軍絕鋒！", "#f6b3ff", true);
        } else if (state.weaponId === "henhun") {
          spawnSlashArc(h.x + h.facing * 105, h.y, h.z + 60, h.facing, 235, "#ff5c24", 0.36);
          spawnRingEffect(h.x + h.facing * 95, h.y, 0, "#38e8ff", 200);
          addFloat(h.x, h.y - 155 - h.z, "★ 恨魂・地脈裂空斬！", "#ffbe66", true);
        } else if (state.weaponId === "dihen") {
          spawnSlashArc(h.x + h.facing * 95, h.y, h.z + 60, h.facing, 210, "#ff4518", 0.36);
          spawnRingEffect(h.x + h.facing * 85, h.y, 10, "#ffd94d", 195);
          addFloat(h.x, h.y - 155 - h.z, "★ 帝恨・焚城烈焰斬！", "#ff9944", true);
        } else if (state.weaponId === "shiquan") {
          spawnSlashArc(h.x + h.facing * 100, h.y, h.z + 60, h.facing, 225, "#c952ff", 0.36);
          spawnRingEffect(h.x + h.facing * 90, h.y, 15, "#ffe066", 205);
          addFloat(h.x, h.y - 155 - h.z, "★ 十全魔兵・十魔亂舞！", "#f0a6ff", true);
        } else if (state.weaponId === "wusetianjing") {
          spawnSlashArc(h.x + h.facing * 100, h.y, h.z + 60, h.facing, 230, "#45f0ff", 0.36);
          spawnRingEffect(h.x + h.facing * 90, h.y, 20, "#ffd966", 205);
          addFloat(h.x, h.y - 155 - h.z, "★ 五色天晶・彩虹貫日！", "#99fff5", true);
        } else if (state.weaponId === "xiehuang") {
          spawnSlashArc(h.x + h.facing * 100, h.y, h.z + 60, h.facing, 225, "#6ef4ff", 0.36);
          spawnRingEffect(h.x + h.facing * 90, h.y, 15, "#ffe066", 205);
          addFloat(h.x, h.y - 155 - h.z, "★ 邪皇・吞雷裂空斬！", "#ffe680", true);
        } else if (state.weaponId === "wanlei") {
          spawnSlashArc(h.x + h.facing * 100, h.y, h.z + 60, h.facing, 230, "#ff5224", 0.36);
          spawnRingEffect(h.x + h.facing * 90, h.y, 20, "#ffe066", 210);
          addFloat(h.x, h.y - 155 - h.z, "★ 萬雷天劍・佛火破魔！", "#ffd966", true);
        } else if (state.weaponId === "diyulei") {
          spawnSlashArc(h.x + h.facing * 100, h.y, h.z + 60, h.facing, 225, "#c966ff", 0.36);
          spawnRingEffect(h.x + h.facing * 90, h.y, 20, "#ffffff", 200);
          addFloat(h.x, h.y - 155 - h.z, "★ 地獄雷刀・紫雷狂劈！", "#e6b8ff", true);
        } else if (state.weaponId === "chunyang") {
          spawnSlashArc(h.x + h.facing * 100, h.y, h.z + 60, h.facing, 225, "#ffe066", 0.36);
          spawnRingEffect(h.x + h.facing * 90, h.y, 15, "#ff9933", 200);
          addFloat(h.x, h.y - 155 - h.z, "★ 純陽寶劍・破邪劍芒！", "#fff2a6", true);
        } else if (state.weaponId === "langya") {
          spawnSlashArc(h.x + h.facing * 105, h.y, h.z + 60, h.facing, 235, "#45f08b", 0.36);
          spawnRingEffect(h.x + h.facing * 95, h.y, 15, "#c966ff", 210);
          addFloat(h.x, h.y - 155 - h.z, "★ 狼牙妖棒・妖氣旋殺！", "#8effb8", true);
        } else if (state.weaponId === "taiyuan") {
          spawnSlashArc(h.x + h.facing * 110, h.y, h.z + 60, h.facing, 245, "#ff3b4d", 0.36);
          spawnRingEffect(h.x + h.facing * 100, h.y, 20, "#6ef4ff", 215);
          addFloat(h.x, h.y - 155 - h.z, "★ 太淵魔刀・魔龍斬天！", "#ff9999", true);
        } else {
          spawnSlashArc(h.x + h.facing * 85, h.y, h.z + 60, h.facing, 185, "#ffd966", 0.34);
          spawnRingEffect(h.x + h.facing * 70, h.y, 0, "#38e8ff", 160);
          addFloat(h.x, h.y - 155 - h.z, "★ 天晶破軍連斬！", "#ffe066", true);
        }
      } else {
        h.state = "heavy";
        h.stateTimer = 0.36;
        h.comboStep = 0;
        h.comboWindow = 0;
        if (state.weaponId === "dual_xiedi") {
          SFX.psychic();
          spawnSlashArc(h.x + h.facing * 72, h.y, h.z + 58, h.facing, 155, "#d946ff", 0.28);
          spawnRingEffect(h.x + h.facing * 72, h.y, 40, "#ff3b6b", 125);
        } else if (state.weaponId === "shennong") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 70, h.y, h.z + 55, h.facing, 150, "#63ff84", 0.26);
        } else if (state.weaponId === "hupo") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 78, h.y, h.z + 58, h.facing, 165, "#ff7b24", 0.28);
        } else if (state.weaponId === "shifang") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 78, h.y, h.z + 58, h.facing, 165, "#5cf2e8", 0.28);
          spawnRingEffect(h.x + h.facing * 75, h.y, 10, "#5cf2e8", 145);
        } else if (state.weaponId === "shihun") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 105, h.y, h.z + 58, h.facing, 210, "#b86bff", 0.30);
          spawnRingEffect(h.x + h.facing * 95, h.y, 10, "#45f08b", 135);
        } else if (state.weaponId === "wuwang") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 82, h.y, h.z + 58, h.facing, 175, "#f266ff", 0.28);
        } else if (state.weaponId === "henhun") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 95, h.y, h.z + 58, h.facing, 200, "#ff5c24", 0.30);
        } else if (state.weaponId === "dihen") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 84, h.y, h.z + 58, h.facing, 180, "#ff4518", 0.30);
          spawnRingEffect(h.x + h.facing * 80, h.y, 15, "#ff8822", 140);
        } else if (state.weaponId === "shiquan") {
          SFX.psychic();
          spawnSlashArc(h.x + h.facing * 88, h.y, h.z + 58, h.facing, 188, "#c952ff", 0.30);
          spawnRingEffect(h.x + h.facing * 82, h.y, 20, "#ffd966", 145);
        } else if (state.weaponId === "wusetianjing") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 88, h.y, h.z + 58, h.facing, 190, "#ff8ce6", 0.28);
          spawnRingEffect(h.x + h.facing * 82, h.y, 15, "#45f0ff", 145);
        } else if (state.weaponId === "xiehuang") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 88, h.y, h.z + 58, h.facing, 190, "#6ef4ff", 0.28);
          spawnRingEffect(h.x + h.facing * 82, h.y, 15, "#ffe066", 150);
        } else if (state.weaponId === "wanlei") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 90, h.y, h.z + 58, h.facing, 195, "#ff5c24", 0.28);
        } else if (state.weaponId === "diyulei") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 90, h.y, h.z + 58, h.facing, 195, "#c966ff", 0.28);
        } else if (state.weaponId === "chunyang") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 88, h.y, h.z + 58, h.facing, 190, "#ffe066", 0.28);
        } else if (state.weaponId === "langya") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 95, h.y, h.z + 58, h.facing, 205, "#45f08b", 0.30);
          spawnRingEffect(h.x + h.facing * 88, h.y, 10, "#45f08b", 155);
        } else if (state.weaponId === "taiyuan") {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 98, h.y, h.z + 58, h.facing, 210, "#ff3b4d", 0.30);
        } else {
          SFX.heavy();
          spawnSlashArc(h.x + h.facing * 70, h.y, h.z + 55, h.facing, 148, "#ff9f43", 0.26);
        }
        triggerShake(0.14, 6);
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

  // 神農尺專屬主動技：醫道回春（補充HP＋毒霧震波）
  function useShennongHeal() {
    if (!gameRunning || gamePaused || !state.hero || state.weaponId !== "shennong") return;
    const h = state.hero;
    if (h.state === "ko" || h.shennongHealCd > 0) return;

    h.shennongHealCd = 8.0;
    const healAmt = 260;
    h.hp = Math.min(h.maxHp, h.hp + healAmt);
    SFX.heal();
    spawnRingEffect(h.x, h.y, 0, "#45f08b", 220);
    spawnRingEffect(h.x, h.y, 20, "#ffe066", 150);
    addFloat(h.x, h.y - 135 - h.z, `🌿 神農回春 +${healAmt} HP`, "#6effaa", true);

    // 同時以毒霧震傷周圍敵人並下劇毒
    state.enemies.forEach((e) => {
      if (e.dead) return;
      if (Math.hypot(e.x - h.x, (e.y - h.y) * 1.2) < 250) {
        applyPoison(e, 5.5);
        damageEnemy(e, 36, e.x >= h.x ? 1 : -1, false, { source: "poison" });
      }
    });
    if (state.boss && state.boss.active && state.boss.state !== "ko") {
      if (Math.hypot(state.boss.x - h.x, (state.boss.y - h.y) * 1.2) < 270) {
        applyPoison(state.boss, 5.5);
        damageBoss(45, state.boss.x >= h.x ? 1 : -1, false, { source: "poison" });
      }
    }
    updateHUD();
  }

  function activateMusou(mType = 1) {
    const h = state.hero;
    h.musou = 0;
    h.musouType = mType;
    h.musouActiveTimer = 15.0; // 約 15 秒專屬必殺技連擊
    h.musouTickTimer = 0.05;
    h.musouHealTick = 0.5;
    h.state = mType === 2 ? "musou2" : "musou";
    h.stateTimer = 0.65;
    h.invulnTimer = 15.0;
    SFX.musou();
    triggerShake(0.45, 13);

    if (state.weaponId === "dual_xiedi") {
      if (mType === 1) {
        // 紛紛擾擾斷風雲（星宿劫主導：全場放射千刀萬劍＋時滯減速）
        h.vz = 260;
        showBanner("紛紛擾擾斷風雲！", "千刀萬劍放射風暴 — 15 秒全場連擊並施加「星宿劫・時滯減速」！", 2.6);
        spawnRingEffect(h.x, h.y, 40, "#ffd966", 280);
        spawnRingEffect(h.x, h.y, 40, "#ff4d6d", 220);
      } else {
        // 蕭蕭殺殺滅紅塵（疚瘋＋星宿劫以氣御兵：高速追蹤飛兵＋精神攻擊錯亂）
        showBanner("蕭蕭殺殺滅紅塵！", "以氣御兵連射星宿劫＆疚瘋 — 15 秒貫穿「精神攻擊」令敵軍錯亂！", 2.6);
        spawnRingEffect(h.x, h.y, 20, "#d946ff", 260);
        spawnRingEffect(h.x, h.y, 40, "#ff3b6b", 210);
      }
    } else if (state.weaponId === "shennong") {
      // 神農尺：逍遙無極（八卦旋轉氣勁＋劇毒連擊＋持續補充HP）
      showBanner("神農尺・逍遙無極！", "15 秒八卦氣勁連擊 — 大範圍劇毒攻勢並持續補充大量 HP！", 2.6);
      spawnRingEffect(h.x, h.y, 0, "#45f08b", 270);
      spawnRingEffect(h.x, h.y, 20, "#ffe066", 210);
    } else if (state.weaponId === "hupo") {
      showBanner("燕王・至尊功！", "純陰玄氣 × 烈陽剛氣雙渦流爆發 — 15 秒暴擊狂斬與嗜血吸血！", 2.6);
      spawnRingEffect(h.x - 40, h.y, 30, "#38e8ff", 260);
      spawnRingEffect(h.x + 40, h.y, 30, "#ff7b24", 260);
    } else if (state.weaponId === "shifang") {
      h.vz = 240;
      showBanner("十方俱滅・十方奇招！", "乾坤巽風捲起多道青藍龍捲風 — 15 秒聚怪連擊並甩出旋轉十方俱滅！", 2.6);
      spawnRingEffect(h.x, h.y, 20, "#5cf2e8", 290);
      spawnRingEffect(h.x, h.y, 40, "#c8a2ff", 220);
    } else if (state.heroId === "wuyong" && (state.weaponId === "shihun" || state.weaponId === "dihen")) {
      const fireTag = state.weaponId === "dihen" ? "烈焰灼燒全場並以" : "";
      showBanner("武勇・一人之下！", `巔峰絕戰領悟之威 — 15 秒${fireTag}紅金巨神震波壓制全場！`, 2.6);
      spawnRingEffect(h.x, h.y, 20, "#ff4518", 300);
      spawnRingEffect(h.x, h.y, 45, "#ffd94d", 240);
    } else if (state.weaponId === "henhun") {
      showBanner("超神兵恨魂・地脈・力限！", "地脈流水勁力急劇運轉 — 15 秒七彩地脈渦流巨鑽貫穿敵陣！", 2.6);
      spawnRingEffect(h.x, h.y, 20, "#38e8ff", 295);
      spawnRingEffect(h.x, h.y, 35, "#ff7b24", 245);
      spawnRingEffect(h.x, h.y, 50, "#45f08b", 200);
    } else if (state.weaponId === "wuwang") {
      showBanner("南宮鐵心・鋒芒傲世！", "無妄魔劍鋒芒畢露 — 15 秒紫白放射劍芒無視格擋全場貫穿！", 2.6);
      spawnRingEffect(h.x, h.y, 30, "#f266ff", 290);
      spawnRingEffect(h.x, h.y, 45, "#ffffff", 230);
    } else if (state.weaponId === "shiquan") {
      showBanner("十全魔兵・魔無神！", "十顆魔珠齊鳴 — 15 秒黑紫魔氣與十彩魔珠轟炸施加全異常狀態！", 2.6);
      spawnRingEffect(h.x, h.y, 25, "#a633ff", 300);
      spawnRingEffect(h.x, h.y, 45, "#ffd966", 240);
    } else if (state.weaponId === "wusetianjing") {
      h.vz = 220;
      showBanner("豪傑劍・英雄訣！", "萬兵之氣匯聚旋風 — 15 秒五色天晶彩虹劍氣全場狂斬並回復 HP！", 2.6);
      spawnRingEffect(h.x, h.y, 25, "#45f08b", 300);
      spawnRingEffect(h.x, h.y, 45, "#ffe066", 250);
      spawnRingEffect(h.x, h.y, 65, "#38e8ff", 200);
    } else if (state.weaponId === "xiehuang") {
      h.vz = 250;
      showBanner("心仁－劍皇訣！", "心劍第七訣合妖兵邪皇 — 15 秒漫天金黃劍絲風暴與雷電貫穿全場！", 2.6);
      spawnRingEffect(h.x, h.y, 35, "#ffe066", 310);
      spawnRingEffect(h.x, h.y, 55, "#6ef4ff", 240);
    } else if (state.weaponId === "wanlei") {
      h.vz = 230;
      showBanner("如來神掌・金頂佛燈！", "神掌火勁逼出萬雷天火 — 15 秒佛光烈焰灼燒全場並持續回血！", 2.6);
      spawnRingEffect(h.x, h.y, 25, "#ff5224", 310);
      spawnRingEffect(h.x, h.y, 50, "#ffe066", 250);
    } else if (state.weaponId === "diyulei") {
      showBanner("紫雷七擊・冬雷霹靂！", "地獄雷刀狂砍暴斬 — 15 秒紫白螺旋霹靂雷鑽貫穿並麻痺減速！", 2.6);
      spawnRingEffect(h.x, h.y, 30, "#c966ff", 300);
      spawnRingEffect(h.x, h.y, 45, "#ffffff", 230);
    } else if (state.weaponId === "chunyang") {
      h.vz = 240;
      showBanner("四靈劍・鳳舞天翔！", "純陽神鳳展翅 — 15 秒四道金焰鳳鳴劍氣齊射灼燒全場！", 2.6);
      spawnRingEffect(h.x, h.y, 35, "#ffe066", 305);
      spawnRingEffect(h.x, h.y, 55, "#ff8824", 245);
    } else if (state.weaponId === "langya") {
      showBanner("天妖屠神法・妖鎖囚神！", "狼牙妖棒急轉扯動妖魔二氣 — 15 秒翠綠紫電漩渦聚怪切割並施加精神錯亂！", 2.6);
      spawnRingEffect(h.x, h.y, 25, "#45f08b", 310);
      spawnRingEffect(h.x, h.y, 45, "#c966ff", 250);
    } else if (state.weaponId === "taiyuan") {
      showBanner("隋煬帝・天魔亂舞！", "太淵魔刀群龍狂嘯 — 15 秒赤紅魔龍與藍白刀氣漫天貫穿吸血！", 2.6);
      spawnRingEffect(h.x, h.y, 25, "#ff3b4d", 310);
      spawnRingEffect(h.x, h.y, 50, "#6ef4ff", 250);
    } else if (state.weaponId === "shihun") {
      showBanner("大羅剎宗・三界滅絕！", "天・地・人三界之力灌入噬魂 — 15 秒七彩滅絕光波貫穿全場！", 2.6);
      spawnRingEffect(h.x, h.y, 20, "#ffe066", 300);
      spawnRingEffect(h.x, h.y, 40, "#ff5e7e", 250);
      spawnRingEffect(h.x, h.y, 60, "#45f0ff", 210);
    } else {
      // 天晶：天晶劍訣
      showBanner("天晶劍訣・光耀眾生！", "15 秒專屬必殺技連擊發動 — 橫掃千軍！", 2.4);
      spawnRingEffect(h.x, h.y, 0, "#38e8ff", 240);
      spawnRingEffect(h.x, h.y, 20, "#ffd966", 190);
    }
    updateComboHint();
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
    addFloat(h.x, h.y - 120, `+${healAmt} 活力粉回復`, "#6effaa", true);
    updateHUD();
  }

  function updateComboHint() {
    const el = $("combo-hint");
    if (!state.hero) return;
    if (state.hero.musouActiveTimer > 0) {
      if (state.weaponId === "dual_xiedi") {
        el.textContent = state.hero.musouType === 1
          ? "✦ 紛紛擾擾斷風雲・時滯劍暴連擊中 ✦"
          : "✦ 蕭蕭殺殺滅紅塵・御兵精神連射中 ✦";
      } else if (state.weaponId === "shennong") {
        el.textContent = "☯ 逍遙無極・八卦劇毒＋持續回血中 ☯";
      } else if (state.weaponId === "hupo") {
        el.textContent = "🔥 至尊功・純陰玄氣×烈陽剛氣狂斬吸血中 ❄";
      } else if (state.weaponId === "shifang") {
        el.textContent = "🌪 十方奇招・八卦龍捲風暴＋旋轉飛輪中 ☯";
      } else if (state.heroId === "wuyong" && (state.weaponId === "shihun" || state.weaponId === "dihen")) {
        el.textContent = "💥 一人之下・紅金巨神震波壓制全場中 💥";
      } else if (state.weaponId === "henhun") {
        el.textContent = "🌀 地脈・力限・七彩渦流巨鑽貫穿中 🌀";
      } else if (state.weaponId === "wuwang") {
        el.textContent = "✦ 鋒芒傲世・紫白放射劍芒無視格擋連斬中 ✦";
      } else if (state.weaponId === "shiquan") {
        el.textContent = "🔮 魔無神・十全魔珠全異能轟炸中 🔮";
      } else if (state.weaponId === "wusetianjing") {
        el.textContent = "💎 豪傑劍・英雄訣・萬兵五彩狂嵐中 💎";
      } else if (state.weaponId === "xiehuang") {
        el.textContent = "⚡ 心仁－劍皇訣・漫天金絲雷暴貫穿中 ⚡";
      } else if (state.weaponId === "wanlei") {
        el.textContent = "🪷 如來神掌・金頂佛燈・萬雷天火灼燒回血中 🪷";
      } else if (state.weaponId === "diyulei") {
        el.textContent = "⚡ 紫雷七擊・冬雷霹靂・紫雷巨鑽貫穿中 ⚡";
      } else if (state.weaponId === "chunyang") {
        el.textContent = "🦅 四靈劍・鳳舞天翔・金鳳劍氣齊射中 🦅";
      } else if (state.weaponId === "langya") {
        el.textContent = "⛓ 天妖屠神法・妖鎖囚神・漩渦聚殺中 ⛓";
      } else if (state.weaponId === "taiyuan") {
        el.textContent = "🐉 天魔亂舞・赤紅魔龍漫天狂殺中 🐉";
      } else if (state.weaponId === "shihun") {
        el.textContent = "🌈 三界滅絕・七彩滅絕光波全場貫穿中 🌈";
      } else {
        el.textContent = "✦ 天晶必殺連擊中！任意移動自動狂斬 ✦";
      }
      el.style.color = "#ffe066";
      return;
    }
    if (state.hero.comboWindow > 0 && state.hero.comboStep === 1) {
      el.textContent = "連技：【輕】→ 輕 → 重";
      el.style.color = "#6ef4ff";
    } else if (state.hero.comboWindow > 0 && state.hero.comboStep >= 2) {
      el.textContent = "連技：輕 → 輕 →【按重攻擊爆發！】";
      el.style.color = "#ffe066";
    } else if (state.weaponId === "dual_xiedi") {
      el.textContent = "輕(星宿劫減速) / 重(疚瘋精神攻擊) / 輕輕重連技";
      el.style.color = "#e6b8ff";
    } else if (state.weaponId === "shennong") {
      el.textContent = "神農尺：攻擊劇毒＋回血 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#8affba";
    } else if (state.weaponId === "hupo") {
      el.textContent = "虎魄：暴擊增傷＋重擊吸血 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#ffbe76";
    } else if (state.weaponId === "shifang") {
      el.textContent = "十方俱滅：重攻／連技旋風聚怪 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#84fff5";
    } else if (state.weaponId === "shihun") {
      el.textContent = "噬魂：重攻／連技展開三節棍超長距＋快吸無雙";
      el.style.color = "#dfb8ff";
    } else if (state.weaponId === "wuwang") {
      el.textContent = "無妄：極速無視格擋高暴擊 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#f6b3ff";
    } else if (state.weaponId === "henhun") {
      el.textContent = "恨魂：超大範圍巨鐮破防 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#ffbe76";
    } else if (state.weaponId === "dihen") {
      el.textContent = "帝恨：全攻擊附帶🔥火燒灼燒扣血 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#ff9966";
    } else if (state.weaponId === "shiquan") {
      el.textContent = "十全魔兵：十珠全異能（毒／緩／燒／瘋） ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#e6b8ff";
    } else if (state.weaponId === "wusetianjing") {
      el.textContent = "五色天晶：五彩破防＋隨機緩／燒／回血 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#99fff5";
    } else if (state.weaponId === "xiehuang") {
      el.textContent = "邪皇：吸雷吞電減速＋破防雷擊 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#ffe680";
    } else if (state.weaponId === "wanlei") {
      el.textContent = "萬雷天劍：萬雷天火灼燒＋破防 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#ffb366";
    } else if (state.weaponId === "diyulei") {
      el.textContent = "地獄雷刀：紫雷麻痺減速＋破防 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#e6b8ff";
    } else if (state.weaponId === "chunyang") {
      el.textContent = "純陽寶劍：純陽破邪灼燒 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#fff2a6";
    } else if (state.weaponId === "langya") {
      el.textContent = "狼牙妖棒：重攻漩渦聚怪＋精神錯亂 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#8effb8";
    } else if (state.weaponId === "taiyuan") {
      el.textContent = "太淵魔刀：超廣龍氣橫掃＋重擊吸血 ｜ 連技：輕 → 輕 → 重";
      el.style.color = "#ff9999";
    } else {
      el.textContent = "連技：輕 → 輕 → 重";
      el.style.color = "#a9efff";
    }
  }

  // ================= 10. 負面狀態施加與傷害判定 =================
  function applyPoison(target, dur = 5.0) {
    const was = target.poisonTimer > 0;
    target.poisonTimer = Math.max(target.poisonTimer || 0, dur);
    if (!target.poisonTick) target.poisonTick = 0.6;
    if (!was) addFloat(target.x, target.y - 130, "☠ 劇毒！", "#7dff66");
  }

  function applyBurn(target, dur = 5.0) {
    const was = target.burnTimer > 0;
    target.burnTimer = Math.max(target.burnTimer || 0, dur);
    if (!target.burnTick) target.burnTick = 0.55;
    if (!was) {
      spawnRingEffect(target.x, target.y, 25, "#ff5c1a", 95);
      addFloat(target.x, target.y - 136, "🔥 帝恨灼燒！", "#ff8833");
    }
  }

  function applySlow(target, dur = 5.0) {
    const was = target.slowTimer > 0;
    target.slowTimer = Math.max(target.slowTimer || 0, dur);
    if (!was) {
      SFX.slow();
      spawnRingEffect(target.x, target.y, 15, "#ffd966", 95);
      addFloat(target.x, target.y - 132, "⏳ 星宿劫・減速！", "#ffe066");
    }
  }

  function applyPsychic(target, dur = 4.0) {
    const was = target.psychicTimer > 0;
    target.psychicTimer = Math.max(target.psychicTimer || 0, dur);
    if (!target.psychicTick) target.psychicTick = 0.75;
    if (!was) {
      SFX.psychic();
      spawnRingEffect(target.x, target.y, 45, "#d946ff", 110);
      addFloat(target.x, target.y - 140, "🌀 疚瘋・精神錯亂！", "#f099ff", true);
    }
  }

  function applyWeaponStatusOnHit(target, attackKind) {
    const h = state.hero;
    if (!h) return;
    if (state.weaponId === "shennong") {
      // 神農尺：攻擊附帶劇毒 + 吸取生機補充 HP
      applyPoison(target, attackKind === "combo" ? 6.5 : 5.0);
      const healAmt = attackKind === "combo" ? 42 : (attackKind === "heavy" ? 18 : 8);
      if (h.hp < h.maxHp) {
        h.hp = Math.min(h.maxHp, h.hp + healAmt);
        if (healAmt >= 18) addFloat(h.x, h.y - 110 - h.z, `+${healAmt} HP`, "#6effaa");
      }
    } else if (state.weaponId === "dual_xiedi") {
      // 雙持星宿劫＋疚瘋：輕攻=星宿劫減速、重攻=疚瘋精神攻擊、連技=雙效齊發
      if (attackKind === "light") {
        applySlow(target, 5.0);
      } else if (attackKind === "heavy") {
        applyPsychic(target, 4.2);
      } else if (attackKind === "combo") {
        applySlow(target, 5.5);
        applyPsychic(target, 4.5);
      }
    } else if (state.weaponId === "hupo") {
      if (attackKind === "heavy" || attackKind === "combo") {
        const leach = attackKind === "combo" ? 45 : 20;
        if (h.hp < h.maxHp) {
          h.hp = Math.min(h.maxHp, h.hp + leach);
          addFloat(h.x, h.y - 115 - h.z, `🩸+${leach} HP`, "#ff9955");
        }
      }
    } else if (state.weaponId === "shifang") {
      if ((attackKind === "heavy" || attackKind === "combo") && target !== state.boss) {
        const pullX = h.x + h.facing * 95;
        target.x += (pullX - target.x) * 0.45;
        target.y += (h.y - target.y) * 0.35;
      }
    } else if (state.weaponId === "shihun") {
      if (h.musouActiveTimer <= 0) {
        const gain = attackKind === "combo" ? 11 : (attackKind === "heavy" ? 7 : 3.5);
        h.musou = Math.min(h.maxMusou, h.musou + gain);
      }
    } else if (state.weaponId === "dihen") {
      applyBurn(target, attackKind === "combo" ? 6.5 : 5.0);
    } else if (state.weaponId === "shiquan") {
      const r = Math.random();
      if (attackKind === "combo") {
        applyBurn(target, 5.0); applySlow(target, 4.5); applyPsychic(target, 4.0);
      } else if (r < 0.28) applyBurn(target, 5.0);
      else if (r < 0.56) applyPoison(target, 5.0);
      else if (r < 0.80) applySlow(target, 4.5);
      else applyPsychic(target, 4.0);
    } else if (state.weaponId === "wusetianjing") {
      const r = Math.random();
      if (r < 0.35) applySlow(target, 4.2);
      else if (r < 0.70) applyBurn(target, 4.2);
      else if (h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + 20);
    } else if (state.weaponId === "xiehuang" || state.weaponId === "diyulei") {
      applySlow(target, attackKind === "combo" ? 5.5 : 4.2);
    } else if (state.weaponId === "wanlei" || state.weaponId === "chunyang") {
      applyBurn(target, attackKind === "combo" ? 6.0 : 4.5);
    } else if (state.weaponId === "langya") {
      if ((attackKind === "heavy" || attackKind === "combo") && target !== state.boss) {
        const pullX = h.x + h.facing * 95;
        target.x += (pullX - target.x) * 0.45;
        target.y += (h.y - target.y) * 0.35;
      }
      if (attackKind === "heavy" || attackKind === "combo") applyPsychic(target, 4.0);
    } else if (state.weaponId === "taiyuan") {
      applyBurn(target, 4.5);
      if (attackKind === "heavy" || attackKind === "combo") {
        const leach = attackKind === "combo" ? 42 : 20;
        if (h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + leach);
      }
    }
  }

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

  function registerHit() {
    state.chain++;
    if (state.chain > state.maxChain) state.maxChain = state.chain;
    state.chainTimer = 3.2;
  }

  function damageEnemy(enemy, dmg, knockX, isHeavy = false, opts = {}) {
    if (enemy.dead) return;
    // 精神錯亂中的敵人承受額外 25% 傷害
    const mult = enemy.psychicTimer > 0 ? 1.25 : 1.0;
    const finalDmg = dmg * mult;
    enemy.hp -= finalDmg;
    if (!opts.isDot) {
      enemy.hurtTimer = isHeavy ? 0.34 : 0.18;
      enemy.flashTimer = 0.14;
      enemy.vx = knockX * (isHeavy ? 260 : 140);
      if (isHeavy) enemy.vz = 260;
      registerHit();
      SFX.hit();
    }

    const color = opts.source === "poison" ? "#7dff66"
      : opts.source === "psychic" ? "#e58cff"
      : (isHeavy ? "#ffe066" : "#ffffff");
    spawnSparks(enemy.x, enemy.y, 65, color, opts.isDot ? 3 : (isHeavy ? 10 : 5));
    const label = opts.source === "poison" ? `☠-${Math.round(finalDmg)}`
      : opts.source === "psychic" ? `🌀-${Math.round(finalDmg)}`
      : `${Math.round(finalDmg)}`;
    addFloat(enemy.x, enemy.y - 105 - enemy.z, label, color, isHeavy);

    if (!opts.isDot && state.hero.musouActiveTimer <= 0) {
      state.hero.musou = Math.min(state.hero.maxMusou, state.hero.musou + (isHeavy ? 4.5 : 2.5));
    }

    if (enemy.hp <= 0) {
      enemy.dead = true;
      enemy.deathTimer = 0.45;
      state.ko++;
      if (state.hero.musouActiveTimer <= 0) {
        state.hero.musou = Math.min(state.hero.maxMusou, state.hero.musou + 4);
      }
      if (Math.random() < 0.16 && state.hero.hp < state.hero.maxHp) {
        state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 25);
      }
    }
  }

  function damageBoss(dmg, knockX, isHeavy = false, opts = {}) {
    const b = state.boss;
    if (!b || !b.active || b.state === "ko") return;

    const bCfg = getStageCfg().boss;
    const ignoreGuard = isHeavy || opts.source === "psychic" || opts.isDot || b.psychicTimer > 0;
    let finalDmg = dmg * (b.psychicTimer > 0 ? 1.25 : 1.0);

    if (b.state === "guard" && !ignoreGuard) {
      finalDmg = Math.round(finalDmg * 0.25);
      SFX.guard();
      spawnSparks(b.x - b.facing * 30, b.y, 90, "#ffe066", 7);
      addFloat(b.x, b.y - 170, `擋格 ${finalDmg}`, "#b5d6fa");
    } else {
      if (b.state === "guard" && !opts.isDot) {
        b.state = "hurt";
        b.stateTimer = 0.45;
        addFloat(b.x, b.y - 195, opts.source === "psychic" ? "精神破防！" : "破防！", "#ffe066", true);
      }
      if (!opts.isDot) {
        b.flashTimer = 0.14;
        SFX.hit();
      }
      const color = opts.source === "poison" ? "#7dff66"
        : opts.source === "psychic" ? "#e58cff"
        : (isHeavy ? "#ffe066" : "#ffffff");
      spawnSparks(b.x, b.y, 95, color, opts.isDot ? 4 : (isHeavy ? 12 : 6));
      const label = opts.source === "poison" ? `☠-${Math.round(finalDmg)}`
        : opts.source === "psychic" ? `🌀-${Math.round(finalDmg)}`
        : `${Math.round(finalDmg)}`;
      addFloat(b.x, b.y - 165, label, color, isHeavy);
    }

    b.hp = Math.max(0, b.hp - finalDmg);
    if (!opts.isDot) {
      registerHit();
      if (state.hero.musouActiveTimer <= 0) {
        state.hero.musou = Math.min(state.hero.maxMusou, state.hero.musou + (isHeavy ? 4 : 2));
      }
    }

    if (!b.phase2 && b.hp <= b.maxHp * 0.5 && b.hp > 0) {
      b.phase2 = true;
      b.state = "special";
      b.stateTimer = 1.15;
      b.aiCooldown = 1.4;
      SFX.bossRoar();
      triggerShake(0.42, 13);
      showBanner(bCfg.phase2Title, bCfg.phase2Sub, 2.5);
      $("boss-phase-tag").textContent = "狂怒階段";

      // 炎神狂怒階段額外釋放 10 方向焚天火球
      if (bCfg.fireNova) {
        for (let i = 0; i < 10; i++) {
          const ang = (Math.PI * 2 * i) / 10;
          state.projectiles.push({
            x: b.x, y: b.y, z: 68,
            vx: Math.cos(ang) * 330, vy: Math.sin(ang) * 240,
            dmg: 68, color: "#ff5e1a", life: 2.2
          });
        }
      }
      const enemyPool = getStageCfg().enemies;
      for (let i = 0; i < 4; i++) {
        const def = enemyPool[Math.floor(Math.random() * enemyPool.length)];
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
      showBanner(`${bCfg.name}・擊破！`, `${getStageCfg().name}魔窟已被徹底攻克！`, 2.4);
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

  // ================= 11. 主更新迴圈 =================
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

    const targetZ = getTargetZoom();
    currentZoom += (targetZ - currentZoom) * Math.min(1, dt * 6);

    updateHero(dt);
    updateEnemies(dt);
    updateBoss(dt);
    updateProjectiles(dt);
    updateHeroProjectiles(dt);
    updateEffects(dt);
    updateCamera(dt);
    updateHUD();
  }

  function updateHero(dt) {
    const h = state.hero;
    if (!h) return;

    if (h.shennongHealCd > 0) h.shennongHealCd = Math.max(0, h.shennongHealCd - dt);
    if (h.invulnTimer > 0 && h.musouActiveTimer <= 0) h.invulnTimer = Math.max(0, h.invulnTimer - dt);
    if (h.comboWindow > 0) {
      h.comboWindow -= dt;
      if (h.comboWindow <= 0) { h.comboStep = 0; updateComboHint(); }
    }

    // ===== 15 秒專屬必殺技連擊系統（天晶劍訣 / 逍遙無極 / 斷風雲 / 滅紅塵） =====
    if (h.musouActiveTimer > 0) {
      h.musouActiveTimer = Math.max(0, h.musouActiveTimer - dt);
      h.invulnTimer = Math.max(h.invulnTimer, 0.2);
      h.musouTickTimer -= dt;

      // 神農尺「逍遙無極」：每 0.5 秒持續回復大量 HP
      if (state.weaponId === "shennong") {
        h.musouHealTick -= dt;
        if (h.musouHealTick <= 0) {
          h.musouHealTick = 0.5;
          if (h.hp < h.maxHp) {
            h.hp = Math.min(h.maxHp, h.hp + 38);
            addFloat(h.x, h.y - 135 - h.z, "+38 HP", "#6effaa");
          }
        }
      }

      if (h.musouTickTimer <= 0) {
        if (state.weaponId === "dual_xiedi" && h.musouType === 1) {
          // 玄天邪帝必殺 1：紛紛擾擾斷風雲（放射千刀萬劍風暴＋全面星宿劫減速）
          h.musouTickTimer = 0.24;
          SFX.slash();
          spawnRingEffect(h.x, h.y, 45 + h.z, Math.random() < 0.5 ? "#ffd966" : "#ff5277", 250);
          spawnSlashArc(h.x + (Math.random() < 0.5 ? 55 : -55), h.y, 65 + h.z, Math.random() < 0.5 ? 1 : -1, 210, "#ffd966", 0.22);
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 290) {
              applySlow(e, 5.5);
              damageEnemy(e, 52, dx >= 0 ? 1 : -1, false);
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 310) {
              applySlow(state.boss, 5.5);
              damageBoss(64, dx >= 0 ? 1 : -1, true);
            }
          }
        } else if (state.weaponId === "dual_xiedi" && h.musouType === 2) {
          // 玄天邪帝必殺 2：蕭蕭殺殺滅紅塵（以氣御兵高速飛射星宿劫金劍＆疚瘋赤刃＋精神攻擊）
          h.musouTickTimer = 0.20;
          SFX.psychic();
          for (let bIdx = 0; bIdx < 2; bIdx++) {
            // 尋找最近活著的目標或向面向方向齊射
            let target = null;
            let bestD = 720;
            state.enemies.forEach((e) => {
              if (e.dead) return;
              const d = Math.hypot(e.x - h.x, e.y - h.y);
              if (d < bestD) { bestD = d; target = e; }
            });
            if (!target && state.boss && state.boss.active && state.boss.state !== "ko") {
              target = state.boss;
            }
            const ang = target
              ? Math.atan2(target.y - h.y, target.x - h.x) + (Math.random() - 0.5) * 0.22
              : (h.facing > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.35;
            const spd = 720;
            state.heroProjectiles.push({
              x: h.x + h.facing * 24,
              y: h.y + (bIdx === 0 ? -18 : 18),
              z: 65 + h.z,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd * 0.78,
              ang,
              kind: bIdx === 0 ? "xingxiu" : "jiufeng",
              dmg: 62,
              life: 1.15,
              hitSet: new Set()
            });
          }
        } else if (state.weaponId === "shennong") {
          h.musouTickTimer = 0.24;
          SFX.slash();
          spawnRingEffect(h.x, h.y, 15 + h.z, Math.random() < 0.5 ? "#45f08b" : "#ffe066", 245);
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.3;
            if (Math.hypot(dx, dy) < 265) {
              applyPoison(e, 6.0);
              damageEnemy(e, 48, dx >= 0 ? 1 : -1, false, { source: "poison" });
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.3;
            if (Math.hypot(dx, dy) < 285) {
              applyPoison(state.boss, 6.0);
              damageBoss(60, dx >= 0 ? 1 : -1, true, { source: "poison" });
            }
          }
        } else if (state.weaponId === "hupo") {
          h.musouTickTimer = 0.22;
          SFX.slash();
          const yinSide = Math.random() < 0.5;
          spawnRingEffect(h.x + (yinSide ? -65 : 65), h.y, 35 + h.z, yinSide ? "#38e8ff" : "#ff7b24", 240);
          spawnSlashArc(h.x + (yinSide ? -50 : 50), h.y, 60 + h.z, yinSide ? -1 : 1, 220, yinSide ? "#5cf2ff" : "#ffa833", 0.22);
          let hitAny = false;
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 285) {
              hitAny = true;
              const crit = Math.random() < 0.35;
              damageEnemy(e, crit ? 78 : 54, dx >= 0 ? 1 : -1, crit);
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 305) {
              hitAny = true;
              damageBoss(72, dx >= 0 ? 1 : -1, true);
            }
          }
          if (hitAny && h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + 14);
        } else if (state.weaponId === "shifang") {
          h.musouTickTimer = 0.26;
          SFX.slash();
          spawnRingEffect(h.x, h.y, 25 + h.z, "#5cf2e8", 275);
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.2;
            if (Math.hypot(dx, dy) < 330) {
              e.x += (h.x - e.x) * 0.16;
              e.y += (h.y - e.y) * 0.16;
              damageEnemy(e, 50, dx >= 0 ? 1 : -1, false);
            }
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.2;
            if (Math.hypot(dx, dy) < 310) damageBoss(62, dx >= 0 ? 1 : -1, true);
          }
          const ang = (performance.now() * 0.009) % (Math.PI * 2);
          state.heroProjectiles.push({
            x: h.x, y: h.y, z: 65 + h.z,
            vx: Math.cos(ang) * 560, vy: Math.sin(ang) * 420,
            ang, kind: "shifang", dmg: 64, life: 1.0, hitSet: new Set()
          });
        } else if (state.weaponId === "shihun") {
          h.musouTickTimer = 0.24;
          SFX.heavy();
          const colors = ["#ff5e7e", "#ffd966", "#45f08b", "#38e8ff", "#b56bff"];
          const col = colors[Math.floor(Math.random() * colors.length)];
          spawnRingEffect(h.x, h.y, 20 + h.z, col, 295);
          const baseAng = h.facing > 0 ? 0 : Math.PI;
          [-0.28, 0, 0.28].forEach((off, idx) => {
            const ang = baseAng + off;
            state.heroProjectiles.push({
              x: h.x + h.facing * 32, y: h.y + (idx - 1) * 26, z: 62 + h.z,
              vx: Math.cos(ang) * 820, vy: Math.sin(ang) * 560,
              ang, kind: "rainbow_beam", color: colors[(idx + Math.floor(performance.now() / 120)) % colors.length],
              dmg: 74, life: 0.95, hitSet: new Set()
            });
          });
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 260) damageEnemy(e, 56, dx >= 0 ? 1 : -1, true);
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.25;
            if (Math.hypot(dx, dy) < 280) damageBoss(68, dx >= 0 ? 1 : -1, true);
          }
        } else {
          // 天晶必殺：天晶劍訣
          h.musouTickTimer = 0.22;
          const sweepDir = Math.random() < 0.5 ? 1 : -1;
          spawnSlashArc(h.x + sweepDir * 40, h.y, 65 + h.z, sweepDir, 190, Math.random() < 0.5 ? "#38e8ff" : "#ffe066", 0.2);
          SFX.slash();
          state.enemies.forEach((e) => {
            if (e.dead) return;
            const dx = e.x - h.x, dy = (e.y - h.y) * 1.35;
            if (Math.hypot(dx, dy) < 240) damageEnemy(e, 48, dx >= 0 ? 1 : -1, false);
          });
          if (state.boss && state.boss.active && state.boss.state !== "ko") {
            const dx = state.boss.x - h.x, dy = (state.boss.y - h.y) * 1.35;
            if (Math.hypot(dx, dy) < 260) damageBoss(60, dx >= 0 ? 1 : -1, true);
          }
        }
      }
      if (h.musouActiveTimer <= 0) updateComboHint();
    }

    if (h.state === "ko") return;

    let mx = input.joyX;
    let my = input.joyY;
    if (input.keys.has("a") || input.keys.has("arrowleft"))  mx -= 1;
    if (input.keys.has("d") || input.keys.has("arrowright")) mx += 1;
    if (input.keys.has("w") || input.keys.has("arrowup"))    my -= 1;
    if (input.keys.has("s") || input.keys.has("arrowdown"))  my += 1;
    const mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; }

    if (mag > 0.35 && !h.guarding && (h.state === "idle" || h.state === "run" || h.z > 0)) {
      h.holdDirTimer += dt;
      if (h.holdDirTimer > 0.6) h.sprinting = true;
    } else {
      h.holdDirTimer = 0;
      h.sprinting = false;
    }

    if (h.stateTimer > 0) {
      h.stateTimer -= dt;
      if (h.state === "light" || h.state === "heavy" || h.state === "combo") checkHeroAttackHits();
      if (h.stateTimer <= 0) h.state = "idle";
    }

    const speedBonus = (HERO_META[state.heroId] || HERO_META.wentian).speedBonus;
    const baseSpeed = (h.musouActiveTimer > 0 ? 360 : (h.sprinting ? 415 : 258)) + speedBonus;
    const canMove = (h.state === "idle" || h.state === "run" || h.state === "musou" || h.state === "musou2" || h.z > 0);
    if (canMove && !h.guarding) {
      h.vx = mx * baseSpeed;
      h.vy = my * (baseSpeed * 0.72);
      if (Math.abs(mx) > 0.1) h.facing = mx > 0 ? 1 : -1;
      if (h.state === "idle" || h.state === "run") h.state = mag > 0.15 ? "run" : "idle";
    } else {
      h.vx *= 0.84;
      h.vy *= 0.84;
    }

    if (h.guarding && h.stateTimer <= 0) h.state = "guard";

    h.x = Math.max(70, Math.min(WORLD_W - 70, h.x + h.vx * dt));
    h.y = Math.max(165, Math.min(WORLD_D - 65, h.y + h.vy * dt));

    if (h.z > 0 || h.vz > 0) {
      h.z += h.vz * dt;
      h.vz -= 1550 * dt;
      if (h.z <= 0) { h.z = 0; h.vz = 0; h.jumpsUsed = 0; }
    }

    if ((h.sprinting || h.musouActiveTimer > 0) && mag > 0.3 && Math.random() < 0.45) {
      h.afterimages.push({ x: h.x, y: h.y, z: h.z, facing: h.facing, life: 0.22 });
    }
    h.afterimages.forEach((a) => { a.life -= dt; });
    h.afterimages = h.afterimages.filter((a) => a.life > 0);

    const zones = getStageCfg().zones;
    let curZone = getStageCfg().name;
    zones.forEach((z) => {
      if (Math.hypot(h.x - z.x, h.y - z.y) < z.r) {
        curZone = z.name;
        if (!state.visitedZones.has(z.id)) {
          state.visitedZones.add(z.id);
          if (!z.isBoss) showBanner(`抵達據點：${z.name}`, "消滅四面八方湧來的敵軍守衛！", 1.8);
        }
        if (z.isBoss && !state.bossTriggered) triggerBossFight();
      }
    });
    $("zone-name").textContent = curZone;
  }

  function checkHeroAttackHits() {
    const h = state.hero;
    const attackKind = h.state; // "light" | "heavy" | "combo"
    const isCombo = attackKind === "combo";
    const isHeavy = attackKind === "heavy" || isCombo;
    const isShihunWhip = state.weaponId === "shihun" && isHeavy;
    const isHenhunWide = state.weaponId === "henhun" || state.weaponId === "taiyuan" || state.weaponId === "langya";
    const rangeX = isShihunWhip ? (isCombo ? 305 : 255)
      : (isHenhunWide ? (isCombo ? 265 : (isHeavy ? 215 : 175)) : (isCombo ? 220 : (isHeavy ? 175 : 145)));
    const rangeY = isShihunWhip ? (isCombo ? 148 : 118)
      : (isHenhunWide ? (isCombo ? 138 : 108) : (isCombo ? 122 : 90));
    const baseDmg = isCombo ? 150 : (isHeavy ? 90 : 44);
    const isCrit = (state.weaponId === "hupo" || state.weaponId === "wuwang") && Math.random() < 0.32;
    let dmg = state.heroId === "xiedi" ? Math.round(baseDmg * 1.08)
      : (state.heroId === "luocha" || state.heroId === "wuyong" ? Math.round(baseDmg * 1.12)
      : (state.heroId === "taiping" ? Math.round(baseDmg * 1.10)
      : (state.heroId === "yanwang" || state.heroId === "tiexin" ? Math.round(baseDmg * 1.06) : baseDmg)));
    if (isCrit) {
      dmg = Math.round(dmg * 1.45);
      addFloat(h.x + h.facing * 65, h.y - 135 - h.z, state.weaponId === "wuwang" ? "✦ 無妄破防暴擊！" : "💥 虎魄暴擊！", state.weaponId === "wuwang" ? "#f6b3ff" : "#ffbe55", true);
    }
    const srcOpt = ((state.weaponId === "dual_xiedi" && isHeavy) || ["wuwang", "shiquan", "wusetianjing", "xiehuang", "wanlei", "diyulei", "chunyang"].includes(state.weaponId)) ? { source: "psychic" } : {};

    state.enemies.forEach((e) => {
      if (e.dead || h.attackHitSet.has(e.id)) return;
      const dx = (e.x - h.x) * h.facing;
      const dy = Math.abs(e.y - h.y);
      if (dx > -45 && dx < rangeX && dy < rangeY) {
        h.attackHitSet.add(e.id);
        applyWeaponStatusOnHit(e, attackKind);
        damageEnemy(e, dmg, h.facing, isHeavy, srcOpt);
      }
    });

    const b = state.boss;
    if (b && b.active && b.state !== "ko" && !h.attackHitSet.has("BOSS")) {
      const dx = (b.x - h.x) * h.facing;
      const dy = Math.abs(b.y - h.y);
      if (dx > -55 && dx < rangeX + 32 && dy < rangeY + 26) {
        h.attackHitSet.add("BOSS");
        applyWeaponStatusOnHit(b, attackKind);
        damageBoss(dmg, h.facing, isHeavy, srcOpt);
      }
    }
  }

  function triggerBossFight() {
    state.bossTriggered = true;
    state.boss.active = true;
    const stCfg = getStageCfg();
    $("boss-hud").classList.remove("hidden");
    $("hud-boss-name").textContent = stCfg.boss.title;
    $("mission-text").textContent = `最終目標：擊倒${stCfg.name}領主「${stCfg.boss.name}」！`;
    SFX.bossRoar();
    triggerShake(0.45, 11);
    showBanner(`領主降臨：${stCfg.boss.name}`, `${stCfg.boss.name}坐鎮${stCfg.zones[stCfg.zones.length - 1].name}，準備展開終極決戰！`, 2.6);
  }

  // ================= 12. 敵軍 AI（支援劇毒、時滯減速、精神錯亂） =================
  function updateEnemies(dt) {
    const h = state.hero;
    if (!h) return;
    const enemyPool = getStageCfg().enemies;

    if (!state.bossDefeated) {
      state.spawnTimer -= dt;
      const aliveCount = state.enemies.filter((e) => !e.dead).length;
      if (state.spawnTimer <= 0 && aliveCount < 22) {
        state.spawnTimer = 3.2;
        const ang = Math.random() * Math.PI * 2;
        const dist = 540 + Math.random() * 260;
        const def = enemyPool[Math.floor(Math.random() * enemyPool.length)];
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

      // 1) 神農尺「☠劇毒」持續扣血
      if (e.poisonTimer > 0) {
        e.poisonTimer -= dt;
        e.poisonTick -= dt;
        if (e.poisonTick <= 0) {
          e.poisonTick = 0.65;
          damageEnemy(e, 20, 0, false, { isDot: true, source: "poison" });
          if (e.dead) return;
        }
      }
      // 1.5) 帝恨／十全魔兵「🔥火燒灼燒」持續扣血
      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.burnTick -= dt;
        if (e.burnTick <= 0) {
          e.burnTick = 0.55;
          damageEnemy(e, 24, 0, false, { isDot: true, source: "burn" });
          if (e.dead) return;
        }
      }

      // 2) 星宿劫「⏳時滯減速」：移速與冷卻減慢 55%
      let speedMult = 1.0;
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        speedMult = 0.45;
      }

      // 3) 疚瘋「🌀精神錯亂」：失控亂跑並持續受精神創傷
      if (e.psychicTimer > 0) {
        e.psychicTimer -= dt;
        e.psychicTick -= dt;
        if (e.psychicTick <= 0) {
          e.psychicTick = 0.78;
          e.wanderAng = Math.random() * Math.PI * 2;
          damageEnemy(e, 24, 0, false, { isDot: true, source: "psychic" });
          if (e.dead) return;
        }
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

      // 陷入精神錯亂時：無法正常攻擊玩家，四處盲目亂竄
      if (e.psychicTimer > 0) {
        const spd = e.def.speed * 0.65 * speedMult;
        e.x = Math.max(70, Math.min(WORLD_W - 70, e.x + Math.cos(e.wanderAng) * spd * dt));
        e.y = Math.max(165, Math.min(WORLD_D - 65, e.y + Math.sin(e.wanderAng) * spd * 0.7 * dt));
        e.facing = Math.cos(e.wanderAng) >= 0 ? 1 : -1;
        return;
      }

      const dx = h.x - e.x;
      const dy = h.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 880) return;

      e.facing = dx >= 0 ? 1 : -1;
      e.atkCd -= dt * speedMult; // 減速也會拖慢敵人出招頻率

      if (e.rushTimer > 0) {
        e.rushTimer -= dt;
        e.x = Math.max(70, Math.min(WORLD_W - 70, e.x + e.rushDirX * e.def.speed * 1.95 * speedMult * dt));
        e.y = Math.max(165, Math.min(WORLD_D - 65, e.y + e.rushDirY * e.def.speed * 1.3 * speedMult * dt));
        if (Math.hypot(h.x - e.x, h.y - e.y) < 75 && h.z < 55) {
          damageHero(e.def.dmg, e.x);
          e.rushTimer = 0;
          e.atkCd = 1.8;
        }
        return;
      }

      if (e.def.isRanged) {
        if (dist > e.def.range) {
          e.x += (dx / dist) * e.def.speed * speedMult * dt;
          e.y += (dy / dist) * e.def.speed * 0.72 * speedMult * dt;
        } else if (dist < 210) {
          e.x -= (dx / dist) * e.def.speed * 0.75 * speedMult * dt;
          e.y -= (dy / dist) * e.def.speed * 0.55 * speedMult * dt;
        }
        if (e.atkCd <= 0 && dist < e.def.range + 60) {
          e.atkCd = 2.0 + Math.random() * 0.8;
          const spd = 340 * (e.slowTimer > 0 ? 0.65 : 1.0);
          state.projectiles.push({
            x: e.x + e.facing * 30, y: e.y, z: 62,
            vx: (dx / dist) * spd, vy: (dy / dist) * spd,
            dmg: e.def.dmg, color: e.def.projColor || "#ff5e5e", life: 2.0
          });
        }
      } else {
        if (dist > e.def.range * 0.82) {
          e.x += (dx / dist) * e.def.speed * speedMult * dt;
          e.y += (dy / dist) * e.def.speed * 0.75 * speedMult * dt;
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
      e.y = Math.max(165, Math.min(WORLD_D - 65, e.y));
    });

    state.enemies = state.enemies.filter((e) => !e.dead || e.deathTimer > 0);
  }

  // ================= 13. Boss AI（凶閻王 / 炎神，支援劇毒／減速／精神攻擊） =================
  function updateBoss(dt) {
    const b = state.boss;
    const h = state.hero;
    if (!b || !b.active || b.state === "ko") return;

    const bCfg = getStageCfg().boss;

    // 1) 神農尺劇毒持續傷害
    if (b.poisonTimer > 0) {
      b.poisonTimer -= dt;
      b.poisonTick -= dt;
      if (b.poisonTick <= 0) {
        b.poisonTick = 0.7;
        damageBoss(34, 0, false, { isDot: true, source: "poison" });
        if (b.state === "ko") return;
      }
    }
    // 1.5) 帝恨／十全魔兵「🔥火燒灼燒」持續傷害
    if (b.burnTimer > 0) {
      b.burnTimer -= dt;
      b.burnTick -= dt;
      if (b.burnTick <= 0) {
        b.burnTick = 0.6;
        damageBoss(40, 0, false, { isDot: true, source: "burn" });
        if (b.state === "ko") return;
      }
    }

    // 2) 星宿劫時滯減速（對 Boss 移速與攻速減慢 48%）
    let speedMult = 1.0;
    if (b.slowTimer > 0) {
      b.slowTimer -= dt;
      speedMult = 0.52;
    }

    // 3) 疚瘋精神攻擊（持續精神創傷＋瓦解格擋）
    if (b.psychicTimer > 0) {
      b.psychicTimer -= dt;
      b.psychicTick -= dt;
      if (b.psychicTick <= 0) {
        b.psychicTick = 0.85;
        damageBoss(38, 0, false, { isDot: true, source: "psychic" });
        if (b.state === "ko") return;
      }
    }

    if (b.flashTimer > 0) b.flashTimer -= dt;
    const dx = h.x - b.x;
    const dy = h.y - b.y;
    const dist = Math.hypot(dx, dy);

    if (b.telegraph) {
      b.telegraph.timer -= dt * speedMult;
      if (b.telegraph.timer <= 0) {
        const tg = b.telegraph;
        b.telegraph = null;
        SFX.heavy();
        triggerShake(0.32, 11);
        spawnRingEffect(tg.x, tg.y, 0, bCfg.fireNova ? "#ff6b1a" : "#ff3b3b", tg.r);
        if (Math.hypot(h.x - tg.x, h.y - tg.y) < tg.r && h.z < 75) {
          damageHero(b.phase2 ? 120 : 88, b.x);
        }
        // 炎神重劈額外噴發 4 顆熔岩火彈
        if (bCfg.fireNova) {
          for (let i = 0; i < 4; i++) {
            const ang = (Math.PI / 2) * i + Math.PI / 4;
            state.projectiles.push({
              x: tg.x, y: tg.y, z: 50,
              vx: Math.cos(ang) * 290, vy: Math.sin(ang) * 210,
              dmg: 50, color: "#ff7024", life: 1.6
            });
          }
        }
      }
    }

    if (b.stateTimer > 0) {
      b.stateTimer -= dt * speedMult;
      if (b.state === "charge") {
        b.x = Math.max(120, Math.min(WORLD_W - 120, b.x + b.facing * (b.phase2 ? 360 : 290) * speedMult * dt));
        if (!b.hitDone && Math.hypot(h.x - b.x, h.y - b.y) < 115 && h.z < 65) {
          b.hitDone = true;
          damageHero(74, b.x);
        }
      } else if (b.state === "light" && !b.hitDone && b.stateTimer < 0.25) {
        b.hitDone = true;
        spawnSlashArc(b.x + b.facing * 82, b.y, 75, b.facing, 158, bCfg.slashColor, 0.24);
        if (dist < 175 && h.z < 70) damageHero(66, b.x);
      }
      if (b.stateTimer <= 0) b.state = "idle";
      return;
    }

    b.facing = dx >= 0 ? 1 : -1;
    b.aiCooldown -= dt * speedMult;

    if (dist > 145) {
      const spd = (b.phase2 ? 178 : 142) * speedMult;
      b.x += (dx / dist) * spd * dt;
      b.y += (dy / dist) * spd * 0.72 * dt;
    }

    if (b.aiCooldown <= 0) {
      const roll = Math.random();
      b.hitDone = false;
      if (dist > 240 && roll < 0.45) {
        b.state = "charge"; b.stateTimer = 0.65; b.aiCooldown = b.phase2 ? 1.15 : 1.55;
      } else if (roll < 0.72) {
        b.state = "heavy"; b.stateTimer = 0.95; b.aiCooldown = b.phase2 ? 1.3 : 1.7;
        b.telegraph = { x: h.x, y: h.y, r: 170, timer: 0.78, maxTimer: 0.78 };
      } else if (roll < 0.88) {
        b.state = "light"; b.stateTimer = 0.45; b.aiCooldown = 1.05;
      } else {
        b.state = "guard"; b.stateTimer = 0.95; b.aiCooldown = 1.2;
      }
    }
  }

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

  // 玄天邪帝「蕭蕭殺殺滅紅塵」御兵飛劍/飛刀更新
  function updateHeroProjectiles(dt) {
    state.heroProjectiles.forEach((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      state.enemies.forEach((e) => {
        if (e.dead || p.hitSet.has(e.id)) return;
        if (Math.hypot(e.x - p.x, (e.y - p.y) * 1.2) < 62) {
          p.hitSet.add(e.id);
          if (p.kind === "xingxiu") applySlow(e, 4.5);
          else if (p.kind === "jiufeng") applyPsychic(e, 4.2);
          else if (p.kind === "shifang") {
            e.x += (p.x - e.x) * 0.25;
            e.y += (p.y - e.y) * 0.25;
          } else if (p.kind === "demon_orb") {
            applyBurn(e, 4.0); applyPoison(e, 4.0);
          }
          damageEnemy(e, p.dmg, p.vx >= 0 ? 1 : -1, p.kind === "rainbow_beam", { source: p.kind === "jiufeng" ? "psychic" : "" });
        }
      });

      const b = state.boss;
      if (b && b.active && b.state !== "ko" && !p.hitSet.has("BOSS")) {
        if (Math.hypot(b.x - p.x, (b.y - p.y) * 1.2) < 88) {
          p.hitSet.add("BOSS");
          if (p.kind === "xingxiu") applySlow(b, 4.5);
          else if (p.kind === "jiufeng") applyPsychic(b, 4.2);
          damageBoss(p.dmg * 0.85, p.vx >= 0 ? 1 : -1, true, { source: p.kind === "jiufeng" ? "psychic" : "" });
        }
      }
    });
    state.heroProjectiles = state.heroProjectiles.filter((p) => p.life > 0);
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
    const z = currentZoom;
    const worldViewW = viewW / z;
    const worldViewH = viewH / z;

    let focusX = h.x;
    let focusY = h.y;
    const b = state.boss;
    if (b && b.active && b.state !== "ko") {
      const dist = Math.hypot(b.x - h.x, b.y - h.y);
      if (dist < 760) {
        focusX = h.x * 0.68 + b.x * 0.32;
        focusY = h.y * 0.68 + b.y * 0.32;
      }
    }

    const targetX = focusX - worldViewW * 0.5;
    const targetY = focusY * 0.62 - worldViewH * 0.58;
    state.camera.x += (targetX - state.camera.x) * Math.min(1, dt * 7);
    state.camera.y += (targetY - state.camera.y) * Math.min(1, dt * 7);

    const maxCamX = Math.max(0, WORLD_W - worldViewW);
    const minCamY = -240;
    const maxCamY = Math.max(minCamY, WORLD_D * 0.62 - worldViewH + 110);
    state.camera.x = Math.max(0, Math.min(maxCamX, state.camera.x));
    state.camera.y = Math.max(minCamY, Math.min(maxCamY, state.camera.y));
  }

  // ================= 14. 45度斜視角全景繪製引擎 =================
  function worldToScreen(wx, wy, wz = 0) {
    const z = currentZoom;
    const depthRatio = Math.max(0, Math.min(1, wy / WORLD_D));
    const scale = (0.76 + depthRatio * 0.32) * z;
    const sx = (wx - state.camera.x) * z;
    const sy = (wy * 0.62 - wz - state.camera.y) * z;
    return { sx, sy, scale };
  }

  function render() {
    const vw = viewW;
    const vh = viewH;
    ctx.clearRect(0, 0, vw, vh);

    ctx.save();
    if (state.shakeTimer > 0) {
      const sp = state.shakePower * (state.shakeTimer / 0.35) * currentZoom;
      ctx.translate((Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp);
    }

    drawPanoramicBackground(vw, vh);
    drawBattlefieldFloor(vw, vh);

    // Boss 紅圈重擊預警
    if (state.boss && state.boss.telegraph) {
      const tg = state.boss.telegraph;
      const p = worldToScreen(tg.x, tg.y, 0);
      const prog = 1 - tg.timer / tg.maxTimer;
      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.scale(1, 0.56);
      ctx.beginPath();
      ctx.arc(0, 0, tg.r * p.scale, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 45, 45, ${0.2 + prog * 0.28})`;
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, 3 * currentZoom);
      ctx.strokeStyle = "#ff5252";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, tg.r * p.scale * prog, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffe066";
      ctx.stroke();
      ctx.restore();
    }

    const drawList = [];
    state.pillars.forEach((pl) => drawList.push({ y: pl.y, fn: () => drawPillar(pl) }));
    state.torches.forEach((tc) => drawList.push({ y: tc.y, fn: () => drawTorch(tc) }));
    state.enemies.forEach((e) => drawList.push({ y: e.y, fn: () => drawEnemy(e) }));
    if (state.boss) drawList.push({ y: state.boss.y, fn: () => drawBoss(state.boss) });
    if (state.hero) drawList.push({ y: state.hero.y, fn: () => drawHero(state.hero) });

    drawList.sort((a, b) => a.y - b.y);
    drawList.forEach((item) => item.fn());

    drawProjectiles();
    drawHeroProjectiles();
    drawEffects();
    drawFloats();
    drawBossDirectionArrow(vw, vh);

    ctx.restore();
    drawMinimap();
  }

  function drawPanoramicBackground(vw, vh) {
    const bgImg = IMG[getStageCfg().bgKey];
    if (!bgImg || !bgImg.complete) {
      ctx.fillStyle = "#0e1a22";
      ctx.fillRect(0, 0, vw, vh);
      return;
    }
    const targetH = Math.max(vh * 0.78, vh - 40);
    const scale = targetH / bgImg.height;
    const tileW = bgImg.width * scale;
    const tileH = bgImg.height * scale;

    ctx.fillStyle = state.stageId === "baihuo" ? "#1a0906" : "#0b181d";
    ctx.fillRect(0, 0, vw, vh);

    const scrollX = state.camera.x * currentZoom * 0.35;
    const startTile = Math.floor(scrollX / tileW) - 1;
    const endTile = Math.ceil((scrollX + vw) / tileW) + 1;

    for (let t = startTile; t <= endTile; t++) {
      const drawX = t * tileW - scrollX;
      ctx.save();
      if (Math.abs(t) % 2 === 1) {
        ctx.translate(drawX + tileW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(bgImg, 0, 0, tileW + 1, tileH);
      } else {
        ctx.drawImage(bgImg, drawX, 0, tileW + 1, tileH);
      }
      ctx.restore();
    }
  }

  function drawBattlefieldFloor(vw, vh) {
    const cfg = getStageCfg();
    const z = currentZoom;
    const worldViewW = vw / z;
    const topEdge = worldToScreen(0, 145, 0).sy;

    const grad = ctx.createLinearGradient(0, topEdge - 25 * z, 0, vh);
    grad.addColorStop(0, cfg.floorColors[0]);
    grad.addColorStop(0.16, cfg.floorColors[1]);
    grad.addColorStop(0.55, cfg.floorColors[2]);
    grad.addColorStop(1, cfg.floorColors[3]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, topEdge - 25 * z, vw, Math.max(0, vh - topEdge + 40 * z));

    ctx.save();
    ctx.strokeStyle = cfg.borderColor;
    ctx.lineWidth = Math.max(1.5, 3 * z);
    ctx.beginPath();
    ctx.moveTo(0, topEdge);
    ctx.lineTo(vw, topEdge);
    ctx.stroke();

    ctx.strokeStyle = cfg.gridColor;
    ctx.lineWidth = Math.max(0.8, 1.2 * z);
    const tileStep = 140;
    const startX = Math.floor(state.camera.x / tileStep) * tileStep;
    for (let wx = startX; wx <= state.camera.x + worldViewW + tileStep; wx += tileStep) {
      const p1 = worldToScreen(wx, 150, 0);
      const p2 = worldToScreen(wx, WORLD_D, 0);
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.stroke();
    }
    for (let wy = 165; wy <= WORLD_D; wy += 120) {
      const p1 = worldToScreen(0, wy, 0);
      const p2 = worldToScreen(WORLD_W, wy, 0);
      ctx.beginPath();
      ctx.moveTo(Math.max(0, p1.sx), p1.sy);
      ctx.lineTo(Math.min(vw, p2.sx), p2.sy);
      ctx.stroke();
    }

    cfg.zones.forEach((zn) => {
      const p = worldToScreen(zn.x, zn.y, 0);
      if (p.sx < -420 || p.sx > vw + 420) return;
      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.scale(1, 0.52);
      ctx.beginPath();
      ctx.arc(0, 0, zn.r * 0.45 * p.scale, 0, Math.PI * 2);
      ctx.strokeStyle = zn.isBoss ? "rgba(255, 66, 66, 0.58)" : cfg.zoneStroke;
      ctx.lineWidth = Math.max(1.5, (zn.isBoss ? 4 : 2.2) * z);
      ctx.stroke();
      ctx.restore();

      const fsz = Math.max(10, Math.round(14 * z));
      ctx.font = `bold ${fsz}px sans-serif`;
      ctx.fillStyle = zn.isBoss ? "#ff8e8e" : (state.stageId === "baihuo" ? "#ffd8a8" : "rgba(195, 245, 238, 0.85)");
      ctx.textAlign = "center";
      ctx.fillText(`【${zn.name}】`, p.sx, p.sy + 18 * z);
    });
    ctx.restore();
  }

  function drawPillar(pl) {
    const p = worldToScreen(pl.x, pl.y, 0);
    if (p.sx < -140 || p.sx > viewW + 140) return;
    const pc = getStageCfg().pillarColors;
    const w = pl.r * 1.45 * p.scale;
    const h = pl.h * p.scale;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, w * 0.74, w * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    const g = ctx.createLinearGradient(p.sx - w / 2, p.sy - h, p.sx + w / 2, p.sy);
    g.addColorStop(0, pc[0]);
    g.addColorStop(0.5, pc[1]);
    g.addColorStop(1, pc[2]);
    ctx.fillStyle = g;
    ctx.fillRect(p.sx - w / 2, p.sy - h, w, h);
    ctx.fillStyle = pc[3];
    ctx.fillRect(p.sx - w * 0.58, p.sy - h - 8 * p.scale, w * 1.16, 10 * p.scale);
    ctx.strokeStyle = getStageCfg().borderColor;
    ctx.lineWidth = Math.max(1, 1.4 * p.scale);
    ctx.strokeRect(p.sx - w / 2, p.sy - h, w, h);
    ctx.restore();
  }

  function drawTorch(tc) {
    const p = worldToScreen(tc.x, tc.y, 0);
    if (p.sx < -90 || p.sx > viewW + 90) return;
    const s = p.scale;
    const flick = Math.sin(performance.now() * 0.015 + tc.x) * 3 * s;
    const tg = getStageCfg().torchGlow;
    ctx.save();
    ctx.fillStyle = "#2b373a";
    ctx.fillRect(p.sx - 8 * s, p.sy - 46 * s, 16 * s, 46 * s);
    ctx.fillStyle = "#48585c";
    ctx.fillRect(p.sx - 16 * s, p.sy - 54 * s, 32 * s, 10 * s);
    const rad = ctx.createRadialGradient(p.sx, p.sy - 62 * s, 2, p.sx, p.sy - 62 * s, 36 * s + flick);
    rad.addColorStop(0, tg[0]);
    rad.addColorStop(0.35, tg[1]);
    rad.addColorStop(1, tg[2]);
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy - 62 * s, 36 * s + Math.abs(flick), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function getHeroSpritePrefix() {
    if (state.heroId === "xiedi") return "xiedi_";
    if (state.heroId === "yanwang") return state.weaponId === "shifang" ? "yanwang_sf_" : "yanwang_hp_";
    if (state.heroId === "luocha") return "luocha_";
    if (state.heroId === "tiexin") return "tiexin_";
    if (state.heroId === "haojie") return "haojie_";
    if (state.heroId === "wenshi") return "wenshi_";
    if (["shimin", "xuangang", "chunfeng", "jiancheng", "yangdi"].includes(state.heroId)) return `${state.heroId}_`;
    if (state.heroId === "wuyong") {
      return state.weaponId === "henhun" ? "wuyong_hh_" : (state.weaponId === "dihen" ? "wuyong_dh_" : "wuyong_sh_");
    }
    if (state.heroId === "taiping") {
      return state.weaponId === "dual_xiedi" ? "taiping_dual_" : (state.weaponId === "shiquan" ? "taiping_sq_" : "taiping_tj_");
    }
    return state.weaponId === "shennong" ? "hero_sn_" : "hero_";
  }

  function getHeroSpriteKey(h) {
    const pfx = getHeroSpritePrefix();
    const baseHero = state.heroId === "wentian" ? "hero_" : `${state.heroId}_`;
    if (h.state === "ko") return baseHero + "ko";
    if (h.state === "hurt") return baseHero + "hurt";
    if (state.weaponId === "dual_xiedi") {
      if (h.musouActiveTimer > 0 && h.musouType === 1 && h.state === "musou") return pfx + "musou1";
      if (h.musouActiveTimer > 0 && h.musouType === 2 && h.state === "musou2") return pfx + "musou2";
      if (h.state === "combo") return pfx + "musou2";
    }
    if (h.state === "musou") return pfx + "musou";
    if (h.state === "combo") return pfx + "combo";
    if (h.state === "heavy") return pfx + "heavy";
    if (h.state === "light") return pfx + "light";
    if (h.guarding || h.state === "guard") return pfx + "guard";
    if (h.z > 8) return pfx + "jump";
    if (h.state === "run") return pfx + "run";
    return pfx + "idle";
  }

  function drawHero(h) {
    const runKey = getHeroSpritePrefix() + "run";
    h.afterimages.forEach((a) => {
      const ap = worldToScreen(a.x, a.y, a.z);
      const im = IMG[runKey];
      if (!im || !im.complete) return;
      ctx.save();
      ctx.globalAlpha = a.life * 1.4;
      ctx.translate(ap.sx, ap.sy);
      ctx.scale(a.facing * ap.scale, ap.scale);
      const dh = 165, dw = (im.width / im.height) * dh;
      ctx.filter = state.heroId === "xiedi" ? "hue-rotate(240deg) brightness(1.4)" : "hue-rotate(120deg) brightness(1.4)";
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
      ctx.restore();
    });

    const p = worldToScreen(h.x, h.y, h.z);
    const groundP = worldToScreen(h.x, h.y, 0);

    ctx.save();
    const shadowScale = Math.max(0.45, 1 - h.z / 320);
    ctx.fillStyle = "rgba(0, 0, 0, 0.52)";
    ctx.beginPath();
    ctx.ellipse(groundP.sx, groundP.sy, 46 * groundP.scale * shadowScale, 18 * groundP.scale * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 腳下定位光圈
    const ringCol = state.heroId === "xiedi" ? "rgba(217, 107, 255, 0.65)"
      : (state.weaponId === "shennong" ? "rgba(69, 240, 139, 0.65)"
      : (state.weaponId === "hupo" ? "rgba(255, 132, 36, 0.72)"
      : (state.weaponId === "shifang" ? "rgba(92, 242, 232, 0.68)"
      : (state.weaponId === "shihun" ? "rgba(184, 107, 255, 0.72)" : "rgba(56, 232, 255, 0.58)"))));
    ctx.save();
    ctx.translate(groundP.sx, groundP.sy);
    ctx.scale(1, 0.48);
    ctx.strokeStyle = h.musouActiveTimer > 0 ? "#ffe066" : ringCol;
    ctx.lineWidth = Math.max(1.5, 2.6 * currentZoom);
    ctx.beginPath();
    ctx.arc(0, 0, 56 * groundP.scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 專屬必殺技視覺氣場（八卦陣 / 紛紛擾擾千劍陣 / 蕭蕭殺殺魔陣 / 天晶光環）
    if (h.musouActiveTimer > 0) {
      const t = performance.now() * 0.008;
      ctx.save();
      ctx.translate(groundP.sx, groundP.sy);
      ctx.scale(1, 0.5);
      if (state.weaponId === "shennong") {
        // 逍遙無極：翠綠＋金黃八卦旋轉氣勁陣
        for (let ring = 0; ring < 2; ring++) {
          const rad = (ring === 0 ? 118 : 82) * groundP.scale;
          ctx.strokeStyle = ring === 0 ? "#45f08b" : "#ffd966";
          ctx.lineWidth = Math.max(2, 4 * currentZoom);
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.stroke();
          // 八卦卦象條紋
          for (let i = 0; i < 8; i++) {
            const a = t * (ring === 0 ? 1 : -1.3) + (Math.PI * 2 * i) / 8;
            ctx.strokeStyle = i % 2 === 0 ? "#6effa8" : "#ffe066";
            ctx.lineWidth = Math.max(2.5, 5 * currentZoom);
            ctx.beginPath();
            ctx.arc(0, 0, rad + 12 * groundP.scale, a, a + 0.45);
            ctx.stroke();
          }
        }
      } else if (state.heroId === "xiedi" && h.musouType === 1) {
        // 紛紛擾擾斷風雲：放射千刀萬劍光束
        for (let i = 0; i < 12; i++) {
          const a = t * 1.4 + (Math.PI * 2 * i) / 12;
          ctx.strokeStyle = i % 2 === 0 ? "#ffd966" : "#ff4d6d";
          ctx.lineWidth = Math.max(2, 4 * currentZoom);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 45 * groundP.scale, Math.sin(a) * 45 * groundP.scale);
          ctx.lineTo(Math.cos(a) * 155 * groundP.scale, Math.sin(a) * 155 * groundP.scale);
          ctx.stroke();
        }
      } else if (state.weaponId === "hupo") {
        for (let s = -1; s <= 1; s += 2) {
          const cx = s * 78 * groundP.scale;
          ctx.strokeStyle = s < 0 ? "#38e8ff" : "#ff7b24";
          ctx.lineWidth = Math.max(2.5, 4.5 * currentZoom);
          for (let k = 0; k < 3; k++) {
            const a = t * (s < 0 ? 1.6 : -1.6) + k * 2.1;
            ctx.beginPath();
            ctx.arc(cx, 0, (42 + k * 18) * groundP.scale, a, a + 1.8);
            ctx.stroke();
          }
        }
      } else if (state.weaponId === "shifang") {
        for (let k = 0; k < 3; k++) {
          const rad = (75 + k * 28) * groundP.scale;
          ctx.strokeStyle = k % 2 === 0 ? "#5cf2e8" : "#c8a2ff";
          ctx.lineWidth = Math.max(2, 4 * currentZoom);
          const a = t * (1.8 - k * 0.35);
          ctx.beginPath();
          ctx.arc(0, 0, rad, a, a + Math.PI * 1.45);
          ctx.stroke();
        }
      } else if (state.weaponId === "shihun") {
        const cols = ["#ff5e7e", "#ffd966", "#45f08b", "#38e8ff", "#b56bff"];
        for (let i = 0; i < 15; i++) {
          const a = t * 1.5 + (Math.PI * 2 * i) / 15;
          ctx.strokeStyle = cols[i % cols.length];
          ctx.lineWidth = Math.max(2.5, 4.5 * currentZoom);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 40 * groundP.scale, Math.sin(a) * 40 * groundP.scale);
          ctx.lineTo(Math.cos(a) * 165 * groundP.scale, Math.sin(a) * 165 * groundP.scale);
          ctx.stroke();
        }
      } else {
        // 蕭蕭殺殺滅紅塵 / 天晶劍訣
        const c1 = state.heroId === "xiedi" ? "#d946ff" : "#38e8ff";
        ctx.strokeStyle = c1;
        ctx.lineWidth = Math.max(2, 4 * currentZoom);
        ctx.beginPath();
        ctx.arc(0, 0, (92 + Math.sin(t * 2) * 8) * groundP.scale, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 4; i++) {
          const ang = t + (Math.PI * 2 * i) / 4;
          ctx.fillStyle = i % 2 === 0 ? c1 : "#ffe066";
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * 105 * groundP.scale, Math.sin(ang) * 105 * groundP.scale, 10 * currentZoom, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    const imgKey = getHeroSpriteKey(h);
    const im = IMG[imgKey] || IMG.hero_idle;
    if (im && im.complete) {
      const bob = (h.state === "run" && h.z === 0) ? Math.abs(Math.sin(performance.now() * 0.016)) * 8 * p.scale : 0;
      ctx.translate(p.sx, p.sy - bob);
      ctx.scale(h.facing * p.scale, p.scale);
      const dh = imgKey.endsWith("_ko") ? 96 : 174;
      const dw = (im.width / im.height) * dh;
      if (h.musouActiveTimer > 0) {
        ctx.shadowColor = state.weaponId === "shennong" ? "#45f08b" : (state.heroId === "xiedi" ? "#d946ff" : "#38e8ff");
        ctx.shadowBlur = 18;
      }
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
    }
    ctx.restore();
  }

  function drawStatusAuras(target, p, gp) {
    const t = performance.now() * 0.006;
    // 星宿劫：時滯減速金色齒輪光環
    if (target.slowTimer > 0) {
      ctx.save();
      ctx.translate(gp.sx, gp.sy);
      ctx.scale(1, 0.5);
      ctx.strokeStyle = "rgba(255, 217, 102, 0.85)";
      ctx.lineWidth = Math.max(1.5, 2.5 * currentZoom);
      ctx.setLineDash([6 * currentZoom, 4 * currentZoom]);
      ctx.beginPath();
      ctx.arc(0, 0, 48 * gp.scale, t, t + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // 神農尺：劇毒翠綠毒氣泡
    if (target.poisonTimer > 0) {
      ctx.save();
      ctx.fillStyle = "rgba(110, 255, 95, 0.72)";
      for (let i = 0; i < 3; i++) {
        const bx = p.sx + Math.sin(t * 2 + i * 2.1) * 24 * p.scale;
        const by = p.sy - ((t * 35 + i * 32) % 90) * p.scale;
        ctx.beginPath();
        ctx.arc(bx, by, 4 * p.scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // 帝恨／十全魔兵：🔥火燒灼燒烈焰粒子
    if (target.burnTimer > 0) {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const fx = p.sx + Math.sin(t * 3.1 + i * 1.7) * 26 * p.scale;
        const fy = p.sy - ((t * 48 + i * 24) % 95) * p.scale;
        ctx.fillStyle = i % 2 === 0 ? "rgba(255, 110, 28, 0.85)" : "rgba(255, 224, 72, 0.82)";
        ctx.beginPath();
        ctx.arc(fx, fy, (4.5 - (i % 2)) * p.scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // 疚瘋：精神錯亂紫紅波紋
    if (target.psychicTimer > 0) {
      ctx.save();
      const hy = p.sy - 115 * p.scale;
      ctx.strokeStyle = "rgba(224, 102, 255, 0.9)";
      ctx.lineWidth = Math.max(1.5, 2.4 * currentZoom);
      ctx.beginPath();
      ctx.ellipse(p.sx, hy, 26 * p.scale, 9 * p.scale, Math.sin(t * 2) * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function buildStatusBadges(target) {
    let s = "";
    if (target.poisonTimer > 0) s += " ☠毒";
    if (target.burnTimer > 0) s += " 🔥燒";
    if (target.slowTimer > 0) s += " ⏳緩";
    if (target.psychicTimer > 0) s += " 🌀瘋";
    return s;
  }

  function drawEnemy(e) {
    const p = worldToScreen(e.x, e.y, e.z);
    if (p.sx < -140 || p.sx > viewW + 140) return;
    const gp = worldToScreen(e.x, e.y, 0);

    ctx.save();
    if (e.dead) ctx.globalAlpha = Math.max(0, e.deathTimer / 0.45);

    ctx.fillStyle = "rgba(0,0,0,0.44)";
    ctx.beginPath();
    ctx.ellipse(gp.sx, gp.sy, 38 * gp.scale, 14 * gp.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!e.dead) drawStatusAuras(e, p, gp);

    const im = IMG[e.def.img];
    if (im && im.complete) {
      const bob = !e.dead ? Math.abs(Math.sin(performance.now() * 0.011 + e.x)) * 5 * p.scale : 0;
      ctx.save();
      ctx.translate(p.sx, p.sy - bob);
      ctx.scale(e.facing * p.scale, p.scale);
      if (e.flashTimer > 0) ctx.filter = "brightness(2.2)";
      else if (e.poisonTimer > 0) ctx.filter = "hue-rotate(65deg) saturate(1.25)";
      else if (e.psychicTimer > 0) ctx.filter = "hue-rotate(255deg) saturate(1.3)";
      const dh = e.def.h;
      const dw = (im.width / im.height) * dh;
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
      ctx.restore();
    }

    if (!e.dead) {
      const bw = Math.max(30, 56 * p.scale);
      const bh = Math.max(3.5, 5.5 * currentZoom);
      const bx = p.sx - bw / 2;
      const by = p.sy - e.def.h * p.scale - Math.max(8, 13 * currentZoom);
      ctx.fillStyle = "rgba(0,0,0,0.72)";
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = e.poisonTimer > 0 ? "#52f06a" : "#e83434";
      ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), bh);

      const fsz = Math.max(8.5, Math.round(11 * currentZoom));
      ctx.font = `bold ${fsz}px sans-serif`;
      ctx.fillStyle = "#f7d996";
      ctx.textAlign = "center";
      ctx.fillText(e.def.name + buildStatusBadges(e), p.sx, by - 3);
    }
    ctx.restore();
  }

  function drawBoss(b) {
    const p = worldToScreen(b.x, b.y, b.z);
    if (p.sx < -260 || p.sx > viewW + 260) return;

    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.58)";
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, 72 * p.scale, 26 * p.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    if (b.state !== "ko") drawStatusAuras(b, p, p);

    const pfx = getStageCfg().boss.prefix;
    const im = IMG[`${pfx}_${b.state}`] || IMG[`${pfx}_idle`];
    if (im && im.complete) {
      ctx.save();
      ctx.translate(p.sx, p.sy);
      ctx.scale(b.facing * p.scale, p.scale);
      if (b.flashTimer > 0) ctx.filter = "brightness(2.0)";
      if (b.phase2 && b.state !== "ko") {
        ctx.shadowColor = getStageCfg().boss.fireNova ? "#ff6b1a" : "#ff2e2e";
        ctx.shadowBlur = 24;
      }
      const dh = b.state === "ko" ? 114 : 230;
      const dw = (im.width / im.height) * dh;
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
      ctx.restore();
    }

    const badges = buildStatusBadges(b);
    if (badges && b.state !== "ko") {
      ctx.font = `bold ${Math.max(11, Math.round(14 * currentZoom))}px sans-serif`;
      ctx.fillStyle = "#ffe066";
      ctx.textAlign = "center";
      ctx.fillText(badges.trim(), p.sx, p.sy - 238 * p.scale);
    }
    ctx.restore();
  }

  function drawProjectiles() {
    state.projectiles.forEach((pr) => {
      const p = worldToScreen(pr.x, pr.y, pr.z);
      ctx.save();
      ctx.fillStyle = pr.color;
      ctx.shadowColor = pr.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, Math.max(4, 8.5 * p.scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, Math.max(2, 3.8 * p.scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawHeroProjectiles() {
    const now = performance.now();
    state.heroProjectiles.forEach((pr) => {
      const p = worldToScreen(pr.x, pr.y, pr.z);
      ctx.save();
      ctx.translate(p.sx, p.sy);
      if (pr.kind === "demon_orb") {
        const col = pr.color || "#c952ff";
        ctx.shadowColor = col;
        ctx.shadowBlur = 18;
        const r = 15 * p.scale;
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.5, col);
        g.addColorStop(1, "rgba(20,0,40,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      if (pr.kind === "rainbow_beam") {
        ctx.rotate(pr.ang);
        const col = pr.color || "#38e8ff";
        ctx.shadowColor = col;
        ctx.shadowBlur = 18;
        const len = 110 * p.scale;
        const w = 16 * p.scale;
        const grad = ctx.createLinearGradient(-len * 0.6, 0, len * 0.6, 0);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.45, col);
        grad.addColorStop(0.85, "#ffffff");
        grad.addColorStop(1, col);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, len * 0.6, w * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      if (pr.kind === "shifang") {
        ctx.rotate(now * 0.022);
        ctx.shadowColor = "#5cf2e8";
        ctx.shadowBlur = 16;
        const im = IMG.weapon_shifang;
        if (im && im.complete) {
          const dh = 104 * p.scale;
          const dw = (im.width / im.height) * dh;
          ctx.drawImage(im, -dw / 2, -dh / 2, dw, dh);
        }
        ctx.restore();
        return;
      }
      const im = pr.kind === "xingxiu" ? IMG.weapon_xingxiu : IMG.weapon_jiufeng;
      ctx.rotate(pr.ang + Math.PI / 2);
      ctx.shadowColor = pr.kind === "xingxiu" ? "#ffd966" : "#d946ff";
      ctx.shadowBlur = 14;
      if (im && im.complete) {
        const dh = 92 * p.scale;
        const dw = (im.width / im.height) * dh;
        ctx.drawImage(im, -dw / 2, -dh / 2, dw, dh);
      } else {
        ctx.fillStyle = pr.kind === "xingxiu" ? "#ffd966" : "#d946ff";
        ctx.fillRect(-5, -35 * p.scale, 10, 70 * p.scale);
      }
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
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(0, 0, ef.r, -Math.PI * 0.62, Math.PI * 0.45);
        ctx.stroke();
      } else if (ef.type === "ring") {
        const curR = ef.maxR * (1 - ratio * 0.7) * p.scale;
        ctx.translate(p.sx, p.sy);
        ctx.scale(1, 0.5);
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = Math.max(2, 6 * ratio * currentZoom);
        ctx.beginPath();
        ctx.arc(0, 0, curR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (ef.type === "spark") {
        ctx.fillStyle = ef.color;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, Math.max(2, 4.5 * ratio * currentZoom), 0, Math.PI * 2);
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
      const sz = Math.max(11, Math.round((fl.big ? 21 : 15) * Math.max(0.65, currentZoom)));
      ctx.font = `${fl.big ? 900 : 800} ${sz}px sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 3.5;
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
    if (bp.sx > 50 && bp.sx < vw - 50 && bp.sy > 50 && bp.sy < vh - 50) return;
    const ang = Math.atan2(bp.sy - vh / 2, bp.sx - vw / 2);
    const rx = vw / 2 + Math.cos(ang) * Math.min(vw * 0.36, 260);
    const ry = vh / 2 + Math.sin(ang) * Math.min(vh * 0.30, 120);
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(ang);
    ctx.fillStyle = "#ff5252";
    ctx.strokeStyle = "#ffe066";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-9, -9);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawMinimap() {
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    miniCtx.clearRect(0, 0, mw, mh);

    miniCtx.fillStyle = state.stageId === "baihuo" ? "#1f0c09" : "#0a1721";
    miniCtx.fillRect(0, 0, mw, mh);

    getStageCfg().zones.forEach((z) => {
      const mx = (z.x / WORLD_W) * mw;
      const my = (z.y / WORLD_D) * mh;
      miniCtx.fillStyle = z.isBoss ? "rgba(255, 58, 58, 0.42)" : "rgba(56, 232, 255, 0.16)";
      miniCtx.beginPath();
      miniCtx.arc(mx, my, z.isBoss ? 14 : 10, 0, Math.PI * 2);
      miniCtx.fill();
    });

    miniCtx.fillStyle = "#ff5e5e";
    state.enemies.forEach((e) => {
      if (e.dead) return;
      miniCtx.fillRect((e.x / WORLD_W) * mw - 1.5, (e.y / WORLD_D) * mh - 1.5, 3, 3);
    });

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

  // ================= 15. HUD 更新 =================
  function configureBattleHUDForLoadout() {
    const meta = HERO_META[state.heroId] || HERO_META.wentian;
    const isDual = state.weaponId === "dual_xiedi";
    const isSN = state.weaponId === "shennong";

    $("hud-hero-avatar").src = meta.portrait;
    $("hud-hero-name").textContent = meta.name;

    const wLbl = $("hud-weapon-label");
    wLbl.className = "weapon-label";
    const wMap = {
      tianjing: ["天晶", ""],
      shennong: ["神農尺", "green"],
      dual_xiedi: ["星宿劫＋疚瘋", "purple"],
      hupo: ["虎魄", "orange"],
      shifang: ["十方俱滅", "teal"],
      shihun: ["噬魂", "violet"],
      wuwang: ["無妄", "magenta"],
      henhun: ["恨魂", "crimson"],
      dihen: ["帝恨", "orange"],
      shiquan: ["十全魔兵", "purple"],
      wusetianjing: ["五色天晶", "rainbow"],
      xiehuang: ["邪皇", "thunder"],
      wanlei: ["萬雷天劍", "crimson"],
      diyulei: ["地獄雷刀", "purple"],
      chunyang: ["純陽寶劍", "orange"],
      langya: ["狼牙妖棒", "green"],
      taiyuan: ["太淵魔刀", "crimson"]
    };
    const [wText, wCls] = wMap[state.weaponId] || ["天晶", ""];
    wLbl.textContent = wText;
    if (wCls) wLbl.classList.add(wCls);

    $("btn-shennong-heal").classList.toggle("hidden", !isSN);

    const bM1 = $("btn-musou");
    const bM2 = $("btn-musou2");
    bM1.classList.remove("shennong-theme", "xiedi-theme", "hupo-theme", "shifang-theme", "luocha-theme", "wuwang-theme", "wuyong-theme", "henhun-theme", "shiquan-theme", "wusetianjing-theme", "xiehuang-theme", "wanlei-theme", "diyulei-theme", "chunyang-theme", "langya-theme", "taiyuan-theme");

    if (isDual) {
      bM1.classList.add("xiedi-theme");
      $("musou1-icon").textContent = "⚔";
      $("musou1-lbl").textContent = "斷風雲";
      bM2.classList.remove("hidden");
      $("light-lbl").textContent = "星宿輕斬";
      $("heavy-lbl").textContent = "疚瘋精神";
    } else if (isSN) {
      bM1.classList.add("shennong-theme");
      $("musou1-icon").textContent = "☯";
      $("musou1-lbl").textContent = "逍遙無極";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "輕攻擊";
      $("heavy-lbl").textContent = "重攻擊";
    } else if (state.weaponId === "hupo") {
      bM1.classList.add("hupo-theme");
      $("musou1-icon").textContent = "🔥";
      $("musou1-lbl").textContent = "至尊功";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "虎魄斬";
      $("heavy-lbl").textContent = "嗜血重劈";
    } else if (state.weaponId === "shifang") {
      bM1.classList.add("shifang-theme");
      $("musou1-icon").textContent = "🌪";
      $("musou1-lbl").textContent = "十方奇招";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "八卦擊";
      $("heavy-lbl").textContent = "旋風聚怪";
    } else if (state.weaponId === "wuwang") {
      bM1.classList.add("wuwang-theme");
      $("musou1-icon").textContent = "✦";
      $("musou1-lbl").textContent = "鋒芒傲世";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "無妄快斬";
      $("heavy-lbl").textContent = "破防重刺";
    } else if (state.heroId === "wuyong" && (state.weaponId === "shihun" || state.weaponId === "dihen")) {
      bM1.classList.add("wuyong-theme");
      $("musou1-icon").textContent = "💥";
      $("musou1-lbl").textContent = "一人之下";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = state.weaponId === "dihen" ? "帝恨火斬" : "長棍掃";
      $("heavy-lbl").textContent = state.weaponId === "dihen" ? "烈焰重劈" : "三節甩擊";
    } else if (state.weaponId === "henhun") {
      bM1.classList.add("henhun-theme");
      $("musou1-icon").textContent = "🌀";
      $("musou1-lbl").textContent = "地脈力限";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "巨鐮橫掃";
      $("heavy-lbl").textContent = "恨魂重劈";
    } else if (state.weaponId === "shiquan") {
      bM1.classList.add("shiquan-theme");
      $("musou1-icon").textContent = "🔮";
      $("musou1-lbl").textContent = "魔無神";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "魔兵連斬";
      $("heavy-lbl").textContent = "十珠重轟";
    } else if (state.weaponId === "wusetianjing") {
      bM1.classList.add("wusetianjing-theme");
      $("musou1-icon").textContent = "💎";
      $("musou1-lbl").textContent = "英雄訣";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "五色快斬";
      $("heavy-lbl").textContent = "彩晶破防";
    } else if (state.weaponId === "xiehuang") {
      bM1.classList.add("xiehuang-theme");
      $("musou1-icon").textContent = "⚡";
      $("musou1-lbl").textContent = "劍皇訣";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "邪皇雷斬";
      $("heavy-lbl").textContent = "吞電重劈";
    } else if (state.weaponId === "wanlei") {
      bM1.classList.add("wanlei-theme");
      $("musou1-icon").textContent = "🪷";
      $("musou1-lbl").textContent = "金頂佛燈";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "天劍斬";
      $("heavy-lbl").textContent = "佛火重劈";
    } else if (state.weaponId === "diyulei") {
      bM1.classList.add("diyulei-theme");
      $("musou1-icon").textContent = "⚡";
      $("musou1-lbl").textContent = "冬雷霹靂";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "雷刀斬";
      $("heavy-lbl").textContent = "紫雷重劈";
    } else if (state.weaponId === "chunyang") {
      bM1.classList.add("chunyang-theme");
      $("musou1-icon").textContent = "🦅";
      $("musou1-lbl").textContent = "鳳舞天翔";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "純陽斬";
      $("heavy-lbl").textContent = "破邪重劈";
    } else if (state.weaponId === "langya") {
      bM1.classList.add("langya-theme");
      $("musou1-icon").textContent = "⛓";
      $("musou1-lbl").textContent = "妖鎖囚神";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "妖棒掃";
      $("heavy-lbl").textContent = "漩渦重砸";
    } else if (state.weaponId === "taiyuan") {
      bM1.classList.add("taiyuan-theme");
      $("musou1-icon").textContent = "🐉";
      $("musou1-lbl").textContent = "天魔亂舞";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "魔刀掃";
      $("heavy-lbl").textContent = "魔龍重斬";
    } else if (state.weaponId === "shihun") {
      bM1.classList.add("luocha-theme");
      $("musou1-icon").textContent = "🌈";
      $("musou1-lbl").textContent = "三界滅絕";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "長棍掃";
      $("heavy-lbl").textContent = "三節甩擊";
    } else {
      $("musou1-icon").textContent = "⚡";
      $("musou1-lbl").textContent = state.heroId === "taiping" ? "光耀眾生" : "天晶劍訣";
      bM2.classList.add("hidden");
      $("light-lbl").textContent = "輕攻擊";
      $("heavy-lbl").textContent = "重攻擊";
    }
    updateComboHint();
  }

  function updateHUD() {
    const h = state.hero;
    if (!h) return;
    $("hero-hp-fill").style.width = `${(h.hp / h.maxHp) * 100}%`;
    $("hero-hp-text").textContent = `${Math.ceil(h.hp)} / ${h.maxHp}`;

    const musouPct = h.musouActiveTimer > 0
      ? (h.musouActiveTimer / 15.0) * 100
      : (h.musou / h.maxMusou) * 100;
    $("hero-musou-fill").style.width = `${musouPct}%`;

    const activeName = state.weaponId === "dual_xiedi"
      ? (h.musouType === 1 ? "斷風雲" : "滅紅塵")
      : (state.heroId === "wuyong" && (state.weaponId === "shihun" || state.weaponId === "dihen")
        ? "一人之下"
        : (({
            shennong: "逍遙無極", hupo: "至尊功", shifang: "十方奇招", wuwang: "鋒芒傲世",
            henhun: "地脈・力限", shiquan: "魔無神", wusetianjing: "英雄訣", xiehuang: "劍皇訣",
            wanlei: "金頂佛燈", diyulei: "冬雷霹靂", chunyang: "鳳舞天翔", langya: "妖鎖囚神",
            taiyuan: "天魔亂舞", shihun: "三界滅絕"
          })[state.weaponId] || "光耀眾生"));
    $("hero-musou-text").textContent = h.musouActiveTimer > 0
      ? `${activeName} ${h.musouActiveTimer.toFixed(1)}s`
      : `無雙 ${Math.floor(musouPct)}%`;

    $("sprint-badge").classList.toggle("hidden", !h.sprinting);
    const mBadge = $("musou-timer-badge");
    if (h.musouActiveTimer > 0) {
      mBadge.classList.remove("hidden");
      mBadge.textContent = `✦ ${h.musouActiveTimer.toFixed(1)}s`;
    } else {
      mBadge.classList.add("hidden");
    }

    const musouReady = h.musou >= h.maxMusou && h.musouActiveTimer <= 0;
    $("btn-musou").classList.toggle("ready", musouReady);
    $("musou-ready-ring").classList.toggle("hidden", !musouReady);
    $("btn-musou2").classList.toggle("ready", musouReady);
    $("musou2-ready-ring").classList.toggle("hidden", !musouReady);

    if (state.weaponId === "shennong") {
      const snBtn = $("btn-shennong-heal");
      const cdTxt = $("sn-heal-cd");
      if (h.shennongHealCd > 0) {
        snBtn.classList.add("cooling");
        cdTxt.textContent = `${Math.ceil(h.shennongHealCd)}s`;
      } else {
        snBtn.classList.remove("cooling");
        cdTxt.textContent = "就緒";
      }
    }

    $("chain-num").textContent = state.chain;
    $("ko-num").textContent = state.ko;
    $("heal-count").textContent = `×${state.healItems}`;

    if (state.boss && state.boss.active) {
      $("boss-hp-fill").style.width = `${(state.boss.hp / state.boss.maxHp) * 100}%`;
      $("boss-hp-text").textContent = `${Math.ceil(state.boss.hp)} / ${state.boss.maxHp}`;
    }
  }

  // ================= 16. 暫停、存檔與結算 =================
  function saveProgress() {
    if (!state.hero || !state.boss) return;
    const payload = {
      savedAt: new Date().toLocaleString("zh-HK"),
      stageId: state.stageId,
      heroId: state.heroId,
      weaponId: state.weaponId,
      elapsed: state.elapsed,
      ko: state.ko,
      maxChain: state.maxChain,
      healItems: state.healItems,
      bossTriggered: state.bossTriggered,
      visitedZones: Array.from(state.visitedZones),
      hero: { x: state.hero.x, y: state.hero.y, hp: state.hero.hp, musou: state.hero.musou },
      boss: { x: state.boss.x, y: state.boss.y, hp: state.boss.hp, active: state.boss.active, phase2: state.boss.phase2 }
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    const toast = $("save-toast");
    toast.classList.remove("hidden");
    setTimeout(() => toast.classList.add("hidden"), 2600);
    refreshSaveButtonOnTitle();
  }

  function getSavedProgress() {
    try {
      const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem(LEGACY_SAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }

  function refreshSaveButtonOnTitle() {
    const saved = getSavedProgress();
    const btn = $("btn-load-save");
    const preview = $("save-preview");
    if (saved) {
      const hName = (HERO_META[saved.heroId] || HERO_META.wentian).name;
      const sName = (STAGE_CONFIGS[saved.stageId] || STAGE_CONFIGS.senluo).name;
      btn.classList.remove("hidden");
      preview.classList.remove("hidden");
      preview.textContent = `存檔：${hName}＠${sName} ｜ 體力 ${Math.ceil(saved.hero.hp)} ｜ K.O. ${saved.ko} ｜ ${saved.savedAt}`;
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
      $("pause-stats").textContent = `${getStageCfg().name} ｜ K.O. ${state.ko} ｜ 最高連擊 ${state.maxChain}`;
    }
  }

  function showResultModal(victory) {
    gamePaused = true;
    const stCfg = getStageCfg();
    const hName = (HERO_META[state.heroId] || HERO_META.wentian).name;
    const modal = $("result-modal");
    modal.classList.remove("hidden");
    $("result-badge").textContent = victory ? "大獲全勝" : "力竭敗退";
    $("result-title").textContent = victory ? `${stCfg.name}・制霸！` : `${hName}重傷撤退`;
    $("result-desc").textContent = victory
      ? `領主「${stCfg.boss.name}」已被徹底擊倒！`
      : "敵軍勢眾，整頓氣力後再戰神兵無雙！";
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

    const nextMap = { senluo: "baihuo", baihuo: "manhuang", manhuang: "tiandimeng", tiandimeng: "yaomeng", yaomeng: "tianbigao", tianbigao: "jilesi" };
    const nextId = victory ? nextMap[state.stageId] : null;
    const nextBtn = $("btn-next-stage");
    if (nextId && STAGE_CONFIGS[nextId]) {
      nextBtn.textContent = `🔥 挑戰下一關：${STAGE_CONFIGS[nextId].name} →`;
      nextBtn.classList.remove("hidden");
    } else {
      nextBtn.classList.add("hidden");
    }
  }

  // ================= 17. 畫面切換與啟動 =================
  function switchScreen(name) {
    Object.values(screens).forEach((s) => { if (s) s.classList.remove("active"); });
    if (screens[name]) screens[name].classList.add("active");
    if (name === "title") refreshSaveButtonOnTitle();
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.visualViewport ? Math.round(window.visualViewport.width) : window.innerWidth;
    viewH = window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight;
    computeAutoZoom();
    currentZoom = getTargetZoom();
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    checkOrientation();
  }

  let rotateDismissed = false;
  function checkOrientation() {
    const isPortrait = window.innerHeight > window.innerWidth;
    $("rotate-overlay").classList.toggle("hidden", !isPortrait || rotateDismissed);
  }

  async function startBattle(saved = null) {
    SFX.unlock();
    state.heroId = saved ? (saved.heroId || "wentian") : selection.heroId;
    state.weaponId = saved ? (saved.weaponId || "tianjing") : selection.weaponId;
    state.stageId = saved ? (saved.stageId || "senluo") : selection.stageId;
    await preloadBattleAssets(state.heroId, state.weaponId, state.stageId);

    const stCfg = getStageCfg();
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
    state.heroProjectiles = [];
    state.effects = [];
    state.floats = [];
    const props = generateEnvironmentProps();
    state.pillars = props.pillars;
    state.torches = props.torches;
    state.hero = createHero(saved ? saved.hero : null);
    state.boss = createBoss(saved ? saved.boss : null);

    populateInitialSquads();
    configureBattleHUDForLoadout();

    $("pause-modal").classList.add("hidden");
    $("result-modal").classList.add("hidden");
    $("boss-hud").classList.toggle("hidden", !state.bossTriggered);
    $("hud-boss-name").textContent = stCfg.boss.title;
    $("boss-phase-tag").textContent = state.boss.phase2 ? "狂怒階段" : stCfg.name;
    $("mission-text").textContent = state.bossTriggered
      ? `最終目標：擊倒${stCfg.name}領主「${stCfg.boss.name}」！`
      : `掃蕩${stCfg.name}敵軍，前往東北方${stCfg.zones[stCfg.zones.length - 1].name}挑戰「${stCfg.boss.name}」！`;

    switchScreen("battle");
    resizeCanvas();
    resetJoystick();

    gameRunning = true;
    gamePaused = false;
    lastTime = performance.now();

    const subTip = state.heroId === "xiedi"
      ? "星宿劫減速・疚瘋精神攻擊・兩招必殺技隨時切換！"
      : (state.weaponId === "shennong"
        ? "神農尺：攻擊劇毒＋左下「🌿神農回春」補HP・必殺「逍遙無極」！"
        : "長按方向高速移動・輕輕重連續技・右上「－／＋」微調視野！");
    showBanner(`${stCfg.id === "senluo" ? "第一關" : "第二關"}：${stCfg.name}`, saved ? "已讀取進度，繼續征戰！" : subTip, 2.8);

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

  // ================= 18. 介面按鈕事件綁定 =================
  $("btn-dismiss-rotate").addEventListener("click", () => {
    rotateDismissed = true;
    $("rotate-overlay").classList.add("hidden");
  });
  $("btn-start-new").addEventListener("click", () => { SFX.unlock(); updateSelectionUI(); switchScreen("hero"); });
  $("btn-load-save").addEventListener("click", () => {
    const saved = getSavedProgress();
    if (saved) startBattle(saved);
  });

  $("btn-back-title").addEventListener("click", () => switchScreen("title"));
  $("btn-to-weapon").addEventListener("click", () => { renderWeaponStepUI(); switchScreen("weapon"); });
  $("btn-back-hero").addEventListener("click", () => { renderHeroStepUI(); switchScreen("hero"); });
  $("btn-to-stage").addEventListener("click", () => { renderStageStepUI(); switchScreen("stage"); });
  $("btn-back-weapon").addEventListener("click", () => { renderWeaponStepUI(); switchScreen("weapon"); });
  $("btn-launch-battle").addEventListener("click", () => startBattle(null));

  $("btn-pause").addEventListener("click", () => togglePause(true));
  $("btn-resume").addEventListener("click", () => togglePause(false));
  $("btn-save-game").addEventListener("click", saveProgress);
  $("btn-restart").addEventListener("click", () => startBattle(null));
  $("btn-quit-title").addEventListener("click", stopBattle);
  $("btn-play-again").addEventListener("click", () => startBattle(null));
  $("btn-next-stage").addEventListener("click", () => {
    const nMap = { senluo: "baihuo", baihuo: "manhuang", manhuang: "tiandimeng", tiandimeng: "yaomeng", yaomeng: "tianbigao", tianbigao: "jilesi" };
    selection.stageId = nMap[state.stageId] || "senluo";
    startBattle(null);
  });
  $("btn-result-title").addEventListener("click", stopBattle);

  $("btn-heal").addEventListener("pointerdown", (e) => { e.preventDefault(); useHealItem(); }, { passive: false });
  $("btn-shennong-heal").addEventListener("pointerdown", (e) => { e.preventDefault(); useShennongHeal(); }, { passive: false });

  $("btn-zoom-out").addEventListener("click", () => adjustUserZoom(-0.12));
  $("btn-zoom-in").addEventListener("click", () => adjustUserZoom(0.12));
  $("btn-zoom-reset").addEventListener("click", resetUserZoom);

  canvas.addEventListener("wheel", (e) => {
    if (!gameRunning || gamePaused) return;
    e.preventDefault();
    adjustUserZoom(e.deltaY > 0 ? -0.1 : 0.1);
  }, { passive: false });

  $("btn-mute").addEventListener("click", () => {
    const muted = SFX.toggleMute();
    $("btn-mute").textContent = muted ? "🔇" : "🔊";
  });

  $("btn-fs-title").addEventListener("click", () => FullscreenMgr.toggle());
  $("btn-fullscreen").addEventListener("click", () => FullscreenMgr.toggle());
  $("btn-pause-fs").addEventListener("click", () => FullscreenMgr.toggle());
  $("btn-toggle-compact").addEventListener("click", () => {
    FullscreenMgr.toggleCompactHud();
    FullscreenMgr.hideIosGuide();
  });
  $("btn-close-ios-fs").addEventListener("click", () => FullscreenMgr.hideIosGuide());

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("orientationchange", () => setTimeout(resizeCanvas, 200));

  // 初始化
  preloadAssets();
  updateSelectionUI();
  refreshSaveButtonOnTitle();
  checkOrientation();
  FullscreenMgr.syncUI();
})();
