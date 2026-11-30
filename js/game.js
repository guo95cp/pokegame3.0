/*
 * 영칼로리포케 주방 체험 — 메인 스크립트
 * 화면 구성: 포케 제조 · 웍 조리 · 픽업대 · 서빙 트레이
 * 네 장면은 같은 자리에 겹쳐 두고, 짧은 페이드로 하나씩 전환합니다.
 */
(() => {
  "use strict";

  const C = window.CONFIG;
  const W = C.stage.width;
  const H = C.stage.height;
  const RM = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dur = (t) => (RM ? t * 0.35 : t);
  const mv = (d) => (RM ? d * 0.25 : d);
  const $ = (s, r = document) => r.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const smooth = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const ING = Object.fromEntries(window.INGREDIENTS.map((i) => [i.id, i]));
  const SIDE = Object.fromEntries(window.SIDES.map((s) => [s.id, s]));
  const NUT = window.NUTRITION || {};

  function el(tag, cls, parent, props) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (props)
      for (const k in props) {
        if (k === "style") Object.assign(e.style, props.style);
        else if (k === "text") e.textContent = props.text;
        else if (k === "html") e.innerHTML = props.html;
        else e.setAttribute(k, props[k]);
      }
    if (parent) parent.appendChild(e);
    return e;
  }
  const px = (v) => `${v}px`;
  function place(e, x, y, w, h) {
    e.style.left = px(x);
    e.style.top = px(y);
    if (w != null) e.style.width = px(w);
    if (h != null) e.style.height = px(h);
    return e;
  }

  /* ============================================================
   *  이미지 로딩 — 없는 파일은 깨진 이미지 대신 임시 그래픽 사용
   * ============================================================ */
  const IMG = {};
  const MISSING = [];
  function placeholderData(label, w = 300, h = 300) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.fillStyle = "rgba(246,241,227,0.92)";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#8a8a8a";
    g.setLineDash([10, 8]);
    g.lineWidth = 4;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = "#555";
    g.font = "bold 26px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label || "이미지 준비 중", w / 2, h / 2);
    return c.toDataURL();
  }
  function loadImage(path, label) {
    if (!path) return Promise.resolve(null);
    if (IMG[path]) return Promise.resolve(IMG[path]);
    return new Promise((res) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        IMG[path] = {
          ok: true,
          img,
          src: img.src,
          w: img.naturalWidth,
          h: img.naturalHeight,
        };
        res(IMG[path]);
      };
      img.onerror = () => {
        MISSING.push(path);
        console.warn("[이미지 없음] 임시 그래픽으로 대체:", path);
        const ph = new Image();
        ph.src = placeholderData(label);
        IMG[path] = { ok: false, img: ph, src: ph.src, w: 300, h: 300 };
        res(IMG[path]);
      };
      img.src = encodeURI(path);
    });
  }
  const isrc = (p) => (IMG[p] ? IMG[p].src : placeholderData());
  const iratio = (p) => (IMG[p] ? IMG[p].h / IMG[p].w : 1);
  const hasImg = (p) => !!(p && IMG[p] && IMG[p].ok);

  function preloadAll(onProgress) {
    const list = [];
    for (const k in C.images) if (C.images[k]) list.push([C.images[k], k]);
    for (const i of window.INGREDIENTS) {
      list.push([i.binImage, i.name], [i.portionImage, i.name]);
      if (i.cookImages)
        for (const s of ["raw", "burnt"])
          if (i.cookImages[s]) list.push([i.cookImages[s], i.name]);
    }
    for (const s of window.SIDES) {
      list.push([s.image, s.name]);
      if (s.trayImage) list.push([s.trayImage, s.name]);
    }
    let done = 0;
    return Promise.all(
      list.map(([p, l]) =>
        loadImage(p, l).then(
          () => onProgress && onProgress(++done / list.length),
        ),
      ),
    );
  }

  /* ============================================================
   *  무대 크기 맞춤 · 좌표 변환
   * ============================================================ */
  const stage = $("#stage");
  const backdrop = $("#backdrop");
  let S = 1,
    OX = 0,
    OY = 0;
  const finePointer = window.matchMedia("(pointer: fine)").matches;
  if (finePointer) stage.classList.add("fine-pointer");

  function fit() {
    const vw = window.innerWidth,
      vh = window.innerHeight;
    S = Math.min(vw / W, vh / H);
    OX = (vw - W * S) / 2;
    OY = (vh - H * S) / 2;
    stage.style.transform = `translate(${OX}px, ${OY}px) scale(${S})`;
    const portraitMobile = vh > vw && !finePointer;
    document.body.classList.toggle("portrait-mobile", portraitMobile);
  }
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", () => setTimeout(fit, 250));
  fit();
  const toStage = (e) => ({ x: (e.clientX - OX) / S, y: (e.clientY - OY) / S });

  /* ============================================================
   *  장면 전환 — 일반 페이지처럼 짧은 페이드
   *  네 장면은 같은 자리(0,0)에 겹쳐 두고 현재 장면만 표시합니다.
   *  (예전처럼 4096×2720 큰 판 위를 카메라로 이동하면 휴대폰이 메모리 부족으로 탭을 종료함)
   * ============================================================ */
  const SCENES = {
    build: { el: $("#sceneBuild"), bg: () => C.images.bgKitchen },
    cook: { el: $("#sceneCook"), bg: () => C.images.bgStove },
    side: { el: $("#sceneSide"), bg: () => C.images.bgKitchen },
    result: { el: $("#sceneResult"), bg: () => C.images.bgKitchen },
  };
  function showScene(name) {
    // display:none 이면 브라우저가 그 장면을 그리지 않고 메모리도 돌려줄 수 있음
    for (const k in SCENES)
      SCENES[k].el.style.display = k === name ? "" : "none";
  }
  showScene("build");
  // 전환용 가림막(장면 위 · HUD 아래)
  const fade = el("div", "", stage, {
    "aria-hidden": "true",
    style: {
      position: "absolute",
      inset: "0",
      background: "#14140f",
      opacity: "0",
      pointerEvents: "none",
      zIndex: "40",
    },
  });
  function setBackdrop(name) {
    const p = SCENES[name].bg();
    backdrop.style.backgroundImage = hasImg(p)
      ? `url("${encodeURI(p)}")`
      : "none";
  }
  async function moveCamera(name) {
    state.scene = name;
    state.busy = true;
    SFX.whoosh();
    fade.style.pointerEvents = "auto"; // 전환 중 입력 막기
    await gsap.to(fade, { opacity: 1, duration: dur(0.16), ease: "power1.in" });
    showScene(name);
    setBackdrop(name);
    await gsap.to(fade, { opacity: 0, duration: dur(0.2), ease: "power1.out" });
    fade.style.pointerEvents = "none";
    state.busy = false;
  }

  /* ============================================================
   *  상태
   * ============================================================ */
  const state = {
    scene: "build",
    busy: true,
    items: [], // 그릇에 담긴 재료 {uid,id,x,y,rot,z,cook}
    order: [], // 영수증 줄 순서(키)
    uid: 1,
    z: 1,
    hold: null, // 집게로 들고 있는 재료
    press: null, // 조리 필요 재료통 누름
    pending: null, // 접시 위에 놓인 조리 완료 고기 {id, cook}
    cooking: null,
    sides: [], // 선택한 사이드 id (순서 유지)
    lastAct: performance.now(),
  };

  /* ============================================================
   *  익힘 표현 — 단계 이미지가 없으면 CSS 필터 + 교차 페이드
   * ============================================================ */
  const RAW_MAX = C.cook.rawMax,
    BURNT_MIN = C.cook.burntMin;
  const doneState = (p) =>
    p < RAW_MAX ? "raw" : p < BURNT_MIN ? "good" : "burnt";
  const DONE_LABEL = { raw: "더 익혀요!", good: "좋아요!", burnt: "탔어요!" };
  function doneWeights(p) {
    const raw = 1 - smooth(RAW_MAX * 0.5, RAW_MAX + 10, p);
    const burnt = smooth(BURNT_MIN - 8, 100, p);
    return {
      raw,
      wet: raw * 0.55,
      burnt: burnt * 0.9,
      char: smooth(BURNT_MIN, 100, p) * 0.55,
    };
  }

  // 재료 이미지 요소(조리 육류는 단계 레이어 포함)
  function makeFood(ing, cook, w) {
    const h = w * iratio(ing.portionImage);
    const f = el("div", "food", null, {
      style: { width: px(w), height: px(h) },
    });
    const base = el("img", "lay-base", f, { alt: "" });
    base.src = isrc(ing.portionImage);
    if (ing.needsCook) {
      const ci = ing.cookImages || {};
      const raw = el("img", "lay-raw" + (hasImg(ci.raw) ? " real" : ""), f, {
        alt: "",
      });
      raw.src = isrc(hasImg(ci.raw) ? ci.raw : ing.portionImage);
      const wet = el("img", "lay-wet", f, { alt: "" });
      wet.src = raw.src;
      const burnt = el(
        "img",
        "lay-burnt" + (hasImg(ci.burnt) ? " real" : ""),
        f,
        { alt: "" },
      );
      burnt.src = isrc(hasImg(ci.burnt) ? ci.burnt : ing.portionImage);
      const ch = el("img", "lay-char", f, { alt: "" });
      ch.src = burnt.src;
      setDoneness(f, cook ? cook.progress : 0);
    }
    f.dataset.w = w;
    f.dataset.h = h;
    return f;
  }
  function setDoneness(f, p) {
    const w = doneWeights(p);
    const q = (c) => f.querySelector(c);
    const r = q(".lay-raw");
    if (!r) return;
    r.style.opacity = w.raw;
    q(".lay-wet").style.opacity = w.wet * 0.7;
    q(".lay-burnt").style.opacity = w.burnt;
    q(".lay-char").style.opacity = w.char;
  }

  /* ============================================================
   *  공통 UI — 손글씨 메모, 흔들기
   * ============================================================ */
  function makeMemo(parent, cfg) {
    const m = el("div", "memo", parent);
    place(m, cfg.x, cfg.y, cfg.width);
    m.innerHTML = "<span class='m-main'></span><small class='m-sub'></small>";
    return m;
  }
  function setMemo(m, main, sub = "", shake = false) {
    if (!m) return;
    const a = m.querySelector(".m-main"),
      b = m.querySelector(".m-sub");
    if (a.textContent === main && b.textContent === sub) {
      if (shake) wiggle(m, 1.4);
      return;
    }
    gsap
      .timeline()
      .to(m, {
        rotationX: 70,
        opacity: 0.4,
        duration: dur(0.14),
        ease: "power1.in",
        transformPerspective: 600,
      })
      .add(() => {
        a.textContent = main;
        b.textContent = sub;
        b.style.display = sub ? "block" : "none";
      })
      .to(m, {
        rotationX: 0,
        opacity: 1,
        duration: dur(0.22),
        ease: "back.out(2)",
      });
    if (shake) wiggle(m, 1.4);
  }
  function wiggle(target, strength = 1) {
    if (!target) return;
    const a = mv(5 * strength);
    gsap.fromTo(
      target,
      { rotation: 0 },
      {
        keyframes: [
          { rotation: -a },
          { rotation: a },
          { rotation: -a * 0.6 },
          { rotation: a * 0.4 },
          { rotation: 0 },
        ],
        duration: dur(0.6),
        ease: "sine.inOut",
        overwrite: "auto",
      },
    );
  }
  function hop(target) {
    gsap.fromTo(
      target,
      { y: 0 },
      {
        keyframes: [
          { y: -mv(18), duration: 0.16, ease: "power2.out" },
          { y: 0, duration: 0.3, ease: "bounce.out" },
        ],
        overwrite: "auto",
      },
    );
  }

  // HUD 메모(결과 화면 등에서 잠깐 보이는 손글씨 쪽지)
  let noteEl = null,
    noteTimer = 0;
  function hudNote(text) {
    if (!noteEl) {
      noteEl = el("div", "memo", $("#hud"), {
        style: {
          left: "50%",
          top: "40px",
          width: "640px",
          marginLeft: "-320px",
          pointerEvents: "none",
          zIndex: 70,
        },
      });
    }
    noteEl.innerHTML = `<span class="m-main">${text}</span>`;
    gsap.fromTo(
      noteEl,
      { y: -160, opacity: 0 },
      { y: 0, opacity: 1, duration: dur(0.4), ease: "back.out(1.6)" },
    );
    clearTimeout(noteTimer);
    noteTimer = setTimeout(
      () => gsap.to(noteEl, { y: -160, opacity: 0, duration: dur(0.35) }),
      2600,
    );
  }

  /* ============================================================
   *  1. 포케 제조 화면
   * ============================================================ */
  const B = C.build;
  const ui = {};
  const bowlCenter = { x: B.bowl.x, y: B.bowl.y };
  const BOWL_REF = 820; // 재료 크기 기준 그릇 지름

  function buildKitchen() {
    const sc = SCENES.build.el;
    const bg = el("img", "scene-bg", sc, { alt: "" });
    bg.src = isrc(C.images.bgKitchen);

    // 식재료 스테이션
    const st = el("div", "station", sc);
    place(st, B.station.x, B.station.y, B.station.width);
    ui.station = st;
    ui.bins = {};
    for (const cat of window.CATEGORIES) {
      const items = window.INGREDIENTS.filter((i) => i.category === cat.id);
      if (!items.length) continue;
      const well = el("div", "station-well", st);
      el("div", `tape cat-label ${cat.id}`, well, { text: cat.label });
      const grid = el("div", "bins", well, {
        style: {
          gridTemplateColumns: `repeat(${B.station.cols}, ${B.station.binSize}px)`,
          gap: px(B.station.gap),
        },
      });
      for (const ing of items) {
        const b = el("button", "bin", grid, {
          "aria-label": `${ing.name}${ing.needsCook ? " (웍에서 굽기)" : ""}`,
          "data-id": ing.id,
          style: {
            width: px(B.station.binSize),
            height: px(B.station.binSize),
          },
        });
        const im = el("img", "", b, { alt: "" });
        im.src = isrc(ing.binImage);
        el("span", "bin-count", b);
        if (ing.needsCook) el("span", "bin-cook", b, { text: "굽기" });
        ui.bins[ing.id] = b;
        if (finePointer) {
          b.addEventListener("pointerenter", () => {
            if (!state.hold)
              gsap.to(b, {
                y: -mv(8),
                scale: 1.04,
                duration: 0.2,
                ease: "power2.out",
              });
          });
          b.addEventListener("pointerleave", () =>
            gsap.to(b, { y: 0, scale: 1, duration: 0.25, ease: "power2.out" }),
          );
        }
        // 키보드 사용자: Enter/Space 로 바로 담기
        b.addEventListener("click", (e) => {
          if (e.detail === 0) keyboardPick(ing.id);
        });
      }
    }

    // 포케 그릇
    const bw = B.bowl.size,
      bh = bw * iratio(C.images.bowl);
    const wrap = el("div", "bowl-wrap", sc);
    place(wrap, B.bowl.x - bw / 2, B.bowl.y - bh / 2, bw, bh);
    const bimg = el("img", "bowl-img", wrap, { alt: "포케 그릇" });
    bimg.src = isrc(C.images.bowl);
    ui.bowl = wrap;
    ui.bowlItems = el("div", "bowl-items", wrap);
    bowlCenter.x = B.bowl.x;
    bowlCenter.y = B.bowl.y;

    // 안내 메모
    ui.memo = makeMemo(sc, B.memo);

    // 영수증 프린터
    const pr = el("div", "printer", sc);
    place(pr, B.printer.x, B.printer.y, B.printer.width);
    const head = el("div", "printer-head", pr);
    const logo = el("img", "", head, { alt: "YOUNGKCAL" });
    logo.src = isrc(C.images.logo);
    el("span", "led", head);
    el("span", "slot", head);
    const clip = el("div", "receipt-clip", pr);
    const rc = el("div", "receipt", clip);
    rc.innerHTML = `<h4>영칼로리포케 주문서</h4><div class="r-sub">주방 · 실시간 출력</div><hr>
      <div class="r-lines" id="rLines"></div><hr>
      <div class="r-nut" id="rNut"></div>
      <div class="r-note">${window.NUTRITION_NOTICE}<br>기본 야채는 합산하지 않았어요.</div>`;
    ui.receiptClip = clip;
    ui.receipt = rc;
    ui.rLines = $("#rLines", rc);
    ui.rNut = $("#rNut", rc);

    // 조리된 고기 접시(대기)
    const pl = el("div", "plate-pending", sc, {
      "aria-label": "구운 고기 접시",
    });
    place(
      pl,
      B.plate.x - B.plate.size / 2,
      B.plate.y - B.plate.size / 2,
      B.plate.size,
    );
    const plImg = el("img", "", pl, { alt: "" });
    plImg.src = isrc(C.images.meatPlate);
    pl.style.display = "none";
    ui.plate = pl;

    // 쓰레기통
    const tr = el("div", "trash", sc, { "aria-label": "쓰레기통" });
    place(
      tr,
      B.trash.x - B.trash.size / 2,
      B.trash.y - B.trash.size / 2,
      B.trash.size,
    );
    const trImg = el("img", "", tr, { alt: "" });
    trImg.src = isrc(C.images.trash);
    ui.lid = trImg; // 뚜껑 없이 통 자체가 반응
    ui.trash = tr;

    // 완성하기(클로슈) · 그릇 비우기
    ui.complete = el("button", "img-btn", sc, {
      "aria-label": "포케 완성하기",
    });
    place(
      ui.complete,
      B.complete.x - B.complete.width / 2,
      B.complete.y - (B.complete.width * iratio(C.images.btnComplete)) / 2,
      B.complete.width,
    );
    el("img", "", ui.complete, { alt: "" }).src = isrc(C.images.btnComplete);
    ui.complete.addEventListener("click", onComplete);

    ui.reset = el("button", "img-btn", sc, { "aria-label": "그릇 비우기" });
    place(ui.reset, B.reset.x, B.reset.y, B.reset.width);
    el("img", "", ui.reset, { alt: "" }).src = isrc(C.images.btnReset);
    ui.reset.addEventListener("click", onResetBowl);
  }

  /* ---------- 집게 ---------- */
  const tongs = {
    el: $("#tongs"),
    img: $("#tongs .tongs-img"),
    food: $("#tongs .tongs-food"),
    x: 0,
    y: 0,
    shown: false,
  };
  function initTongs() {
    const t = B.tongs;
    tongs.img.src = isrc(C.images.tongs);
    tongs.w = t.width;
    tongs.h = t.width * iratio(C.images.tongs);
    tongs.el.style.width = px(tongs.w);
    tongs.tipX = t.tipX * tongs.w;
    tongs.tipY = t.tipY * tongs.h;
    tongs.img.style.transformOrigin = `${t.hingeX * 100}% ${t.hingeY * 100}%`;
    gsap.set(tongs.el, {
      transformOrigin: `${tongs.tipX}px ${tongs.tipY}px`,
      rotation: t.angle,
    });
    tongs.food.style.left = px(tongs.tipX);
    tongs.food.style.top = px(tongs.tipY);
    tongsTo(W / 2, H / 2);
  }
  function tongsTo(x, y) {
    tongs.x = x;
    tongs.y = y;
    gsap.set(tongs.el, { x: x - tongs.tipX, y: y - tongs.tipY });
  }
  function tongsGlide(x, y, d = 0.25) {
    return new Promise((res) => {
      const o = { x: tongs.x, y: tongs.y };
      gsap.to(o, {
        x,
        y,
        duration: dur(d),
        ease: "power2.inOut",
        onUpdate: () => tongsTo(o.x, o.y),
        onComplete: res,
      });
    });
  }
  function tongsShow(v) {
    if (tongs.shown === v) return;
    tongs.shown = v;
    gsap.to(tongs.el, { opacity: v ? 1 : 0, duration: 0.15 });
  }
  const tongsClose = () =>
    gsap.to(tongs.img, {
      scaleY: 0.84,
      duration: dur(0.12),
      ease: "power2.out",
    });
  const tongsOpen = () =>
    gsap.to(tongs.img, {
      scaleY: 1.14,
      duration: dur(0.1),
      ease: "power2.out",
    });
  const tongsRest = () => gsap.to(tongs.img, { scaleY: 1, duration: dur(0.2) });
  function tongsHold(food) {
    tongs.food.innerHTML = "";
    if (!food) return;
    const w = +food.dataset.w,
      h = +food.dataset.h;
    food.style.left = px(-w / 2);
    food.style.top = px(-h / 2);
    tongs.food.appendChild(food);
    gsap.fromTo(
      food,
      { scale: 0.45, rotation: -B.tongs.angle - 10 },
      {
        scale: 0.82,
        rotation: -B.tongs.angle,
        duration: dur(0.22),
        ease: "back.out(2)",
      },
    );
  }

  /* ---------- 그릇 재료 ---------- */
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const inBowl = (pt) =>
    dist(pt, bowlCenter) <= B.bowl.size * B.bowl.dropRadius;
  const trashCenter = () => ({ x: B.trash.x, y: B.trash.y });
  const inTrash = (pt) => dist(pt, trashCenter()) <= B.trash.size * 0.6;
  function clampToBowl(local) {
    const r = B.bowl.size * B.bowl.placeRadius;
    const d = Math.hypot(local.x, local.y);
    if (d > r) {
      local.x *= r / d;
      local.y *= r / d;
    }
    return local;
  }
  const countOf = (id) =>
    state.items.filter((i) => i.id === id).length +
    (state.pending && state.pending.id === id ? 1 : 0);

  function itemElement(item) {
    const ing = ING[item.id];
    const k = B.bowl.size / BOWL_REF;
    const w = ing.bowlWidth * k;
    const p = el("div", "placed", ui.bowlItems, { "data-uid": item.uid });
    const f = makeFood(ing, item.cook, w);
    p.appendChild(f);
    p.style.width = px(w);
    p.style.height = f.dataset.h + "px";
    p.style.left = px(B.bowl.size / 2);
    p.style.top = px((B.bowl.size * iratio(C.images.bowl)) / 2);
    gsap.set(p, {
      xPercent: -50,
      yPercent: -50,
      x: item.x,
      y: item.y,
      rotation: item.rot,
      zIndex: item.z,
    });
    item.el = p;
    return p;
  }

  function dropAnimation(item, fromRot) {
    const p = item.el,
      f = p.firstChild;
    const b = mv(B.dropBounce);
    gsap.set(p, { zIndex: item.z });
    gsap.fromTo(
      p,
      { rotation: fromRot },
      { rotation: item.rot, duration: dur(0.42), ease: "power2.out" },
    );
    gsap
      .timeline()
      .fromTo(
        f,
        { y: -mv(120), scale: 0.86 },
        { y: 0, scale: 1, duration: dur(0.26), ease: "power2.in" },
      )
      .add(() => SFX.drop())
      .to(f, { scaleY: 0.92, scaleX: 1.05, duration: 0.05, ease: "power1.out" })
      .to(f, {
        y: -b,
        scaleY: 1.02,
        scaleX: 0.99,
        duration: dur(0.13),
        ease: "power1.out",
      })
      .to(f, {
        y: 0,
        scaleY: 1,
        scaleX: 1,
        duration: dur(0.16),
        ease: "bounce.out",
      });
  }

  function addToBowl(id, cook, local) {
    const item = {
      uid: state.uid++,
      id,
      x: local.x,
      y: local.y,
      rot: rand(-B.dropRotateRange, B.dropRotateRange),
      z: ++state.z,
      cook: cook || null,
    };
    state.items.push(item);
    itemElement(item);
    dropAnimation(item, item.rot + rand(-40, 40));
    refreshReceipt(receiptKey(item));
    refreshBins();
    return item;
  }
  function removeItem(uid) {
    const i = state.items.findIndex((x) => x.uid === uid);
    if (i < 0) return;
    const [it] = state.items.splice(i, 1);
    it.el && it.el.remove();
    refreshReceipt();
    refreshBins();
  }

  function refreshBins() {
    for (const ing of window.INGREDIENTS) {
      const b = ui.bins[ing.id];
      const n = countOf(ing.id);
      b.classList.toggle("has-count", n > 0);
      b.querySelector(".bin-count").textContent = `×${n}`;
      b.classList.toggle("maxed", n >= ing.maxCount);
    }
  }

  /* ---------- 영수증 ---------- */
  const receiptKey = (it) => it.id + (it.cook ? ":" + it.cook.state : "");
  function aggregate() {
    const map = new Map();
    for (const it of state.items) {
      const k = receiptKey(it);
      if (!map.has(k))
        map.set(k, { key: k, id: it.id, cook: it.cook, qty: 0, prog: [] });
      const r = map.get(k);
      r.qty++;
      if (it.cook) r.prog.push(it.cook.progress);
    }
    return map;
  }
  function nutritionTotals() {
    const t = {
      calories: 0,
      protein: 0,
      carbohydrate: 0,
      fat: 0,
      sugar: 0,
      sodium: 0,
      known: 0,
      unknown: 0,
    };
    for (const it of state.items) {
      const n = NUT[it.id];
      if (!n) {
        t.unknown++;
        continue;
      }
      t.known++;
      for (const k of [
        "calories",
        "protein",
        "carbohydrate",
        "fat",
        "sugar",
        "sodium",
      ])
        t[k] += n[k] || 0;
    }
    return t;
  }
  const fmt = (v, d = 1) =>
    (Math.round(v * 10 ** d) / 10 ** d).toLocaleString("ko-KR");
  function nutritionHTML(t) {
    return `<span class="big">단백질</span><span class="big">${fmt(t.protein)} g</span>
      <span>열량</span><span>${fmt(t.calories, 0)} kcal</span>
      <span>탄수화물</span><span>${fmt(t.carbohydrate)} g</span>
      <span>지방</span><span>${fmt(t.fat)} g</span>
      <span>당류</span><span>${fmt(t.sugar)} g</span>
      <span>나트륨</span><span>${fmt(t.sodium, 0)} mg</span>`;
  }
  function lineHTML(r) {
    const ing = ING[r.id];
    const tag = r.cook
      ? `<span class="tag ${r.cook.state === "good" ? "good" : ""}">${DONE_LABEL[r.cook.state]}</span>`
      : "";
    return `<span class="n">${ing.name} ${tag}</span><span class="q">x${r.qty}</span>`;
  }
  function refreshReceipt(flashKey) {
    const agg = aggregate();
    state.order = state.order.filter((k) => agg.has(k));
    for (const k of agg.keys())
      if (!state.order.includes(k)) state.order.push(k);
    const before = ui.receiptClip.offsetHeight;
    const isNew =
      flashKey &&
      !ui.rLines.querySelector(`[data-k="${CSS.escape(flashKey)}"]`);
    ui.rLines.innerHTML = state.order.length
      ? ""
      : `<div class="r-empty">— 담은 재료가 없어요 —</div>`;
    for (const k of state.order) {
      const line = el("div", "r-line", ui.rLines, {
        "data-k": k,
        html: lineHTML(agg.get(k)),
      });
      if (k === flashKey) line.classList.add("flash");
    }
    ui.rLines.style.maxHeight = "560px";
    ui.rLines.style.overflow = "hidden";
    // 최근 줄이 보이도록
    const over = ui.rLines.scrollHeight - 560;
    ui.rLines.scrollTop = over > 0 ? over : 0;
    ui.rNut.innerHTML = nutritionHTML(nutritionTotals());
    if (flashKey) {
      SFX.receipt();
      const after = ui.receiptClip.scrollHeight;
      const feed = isNew ? Math.max(after - before, 30) : 0;
      gsap.fromTo(
        ui.receipt,
        { y: -mv(feed || 12) },
        {
          y: 0,
          duration: dur(isNew ? 0.5 : 0.25),
          ease: "steps(" + (isNew ? 6 : 3) + ")",
        },
      );
    }
  }

  /* ---------- 쓰레기통 뚜껑 ---------- */
  let lidHot = false;
  function lidPeek(on) {
    if (on === lidHot) return;
    lidHot = on;
    ui.trash.classList.toggle("hot", on);
    if (on) SFX.lidOpen();
    gsap.to(ui.lid, {
      scale: on ? 1.08 : 1,
      duration: dur(0.18),
      ease: "power2.out",
    });
  }
  function lidSlam() {
    lidHot = false;
    ui.trash.classList.remove("hot");
    return gsap
      .timeline()
      .to(ui.lid, {
        scale: 0.94,
        duration: dur(0.12),
        ease: "power2.out",
        delay: 0.12,
        onStart: () => setTimeout(() => SFX.lid(), 60),
      })
      .to(ui.lid, { scale: 1, duration: dur(0.3), ease: "elastic.out(1,0.4)" });
  }

  /* ---------- 집기 / 놓기 ---------- */
  function binCenter(id) {
    const r = ui.bins[id].getBoundingClientRect();
    return {
      x: (r.left + r.width / 2 - OX) / S,
      y: (r.top + r.height / 2 - OY) / S,
    };
  }
  function bowlLocalToStage(it) {
    return { x: bowlCenter.x + it.x, y: bowlCenter.y + it.y };
  }

  function startHold(info, pt, pointerId) {
    const ing = ING[info.id];
    const k = B.bowl.size / BOWL_REF;
    const food = makeFood(ing, info.cook, ing.bowlWidth * k);
    state.hold = Object.assign(info, {
      start: pt,
      moved: 0,
      mode: "drag",
      pointerId,
    });
    tongsShow(true);
    tongsTo(pt.x, pt.y);
    tongsHold(food);
    tongsClose();
    SFX.pick();
    if (info.source === "bin") hop(ui.bins[info.id]);
    if (info.source === "bowl") info.item.el.classList.add("lifted");
    if (info.source === "plate") {
      const pf = ui.plate.querySelector(".food");
      if (pf) pf.style.visibility = "hidden";
    }
    setMemo(ui.memo, "그릇 위에 내려놓으세요", "쓰레기통에 넣으면 버려져요");
  }

  async function resolveHold(pt) {
    const h = state.hold;
    if (!h) return;
    state.hold = null;
    state.busy = true;
    lidPeek(false);
    if (inTrash(pt)) {
      await discardAnim(pt);
      if (h.source === "bowl") removeItem(h.item.uid);
      if (h.source === "plate") clearPending();
      afterHold();
      setMemo(ui.memo, "버렸어요!", "다른 재료를 집어보세요");
    } else if (inBowl(pt)) {
      const local = clampToBowl({
        x: pt.x - bowlCenter.x,
        y: pt.y - bowlCenter.y,
      });
      tongsOpen();
      tongs.food.innerHTML = "";
      if (h.source === "bowl") {
        const it = h.item;
        const fromRot = it.rot;
        it.x = local.x;
        it.y = local.y;
        it.z = ++state.z;
        it.rot = clamp(it.rot + rand(-14, 14), -180, 180);
        it.el.classList.remove("lifted");
        gsap.set(it.el, { x: it.x, y: it.y });
        dropAnimation(it, fromRot - 12);
      } else {
        addToBowl(h.id, h.cook, local);
        if (h.source === "plate") clearPending();
      }
      // 떨어지는 애니메이션 중에도 바로 다음 재료를 집을 수 있게
      state.busy = false;
      afterHold();
      defaultMemo();
    } else {
      await returnAnim(h);
      afterHold();
      defaultMemo();
    }
    state.busy = false;
  }
  function afterHold() {
    tongs.food.innerHTML = "";
    gsap.to(tongs.img, { scaleY: 1, duration: dur(0.2), delay: dur(0.16) });
    if (!finePointer)
      gsap.delayedCall(dur(0.3), () => {
        if (!state.hold) tongsShow(false);
      });
  }
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

  async function discardAnim(pt) {
    const f = tongs.food.firstChild;
    const c = trashCenter();
    lidPeek(true);
    await tongsGlide(c.x, c.y - 30, Math.min(0.25, dist(pt, c) / 1500));
    tongsOpen();
    if (f)
      await gsap.to(f, {
        y: 40,
        scale: 0.3,
        opacity: 0,
        duration: dur(0.25),
        ease: "power2.in",
      });
    tongs.food.innerHTML = "";
    lidSlam();
    await wait(dur(0.2));
  }
  async function returnAnim(h) {
    let target;
    if (h.source === "bin") target = binCenter(h.id);
    else if (h.source === "bowl") target = bowlLocalToStage(h.item);
    else target = { x: B.plate.x, y: B.plate.y };
    await tongsGlide(target.x, target.y, 0.3);
    tongsOpen();
    if (h.source === "bowl") {
      h.item.el.classList.remove("lifted");
      dropAnimation(h.item, h.item.rot);
    }
    if (h.source === "plate") {
      const pf = ui.plate.querySelector(".food");
      if (pf) pf.style.visibility = "visible";
      SFX.drop();
    }
    if (h.source === "bin") {
      const f = tongs.food.firstChild;
      if (f) await gsap.to(f, { scale: 0.3, opacity: 0, duration: dur(0.18) });
      SFX.drop();
    }
    tongs.food.innerHTML = "";
    await wait(0.12);
  }

  // 키보드: 재료통에서 바로 그릇 빈 자리에 담기
  function keyboardPick(id) {
    if (state.busy || state.scene !== "build") return;
    const ing = ING[id];
    if (countOf(id) >= ing.maxCount) return maxedFeedback(id);
    if (ing.needsCook) return goCook(id);
    const a = rand(0, Math.PI * 2),
      r = rand(0, B.bowl.size * B.bowl.placeRadius);
    SFX.pick();
    addToBowl(id, null, { x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  function maxedFeedback(id) {
    wiggle(ui.bins[id]);
    setMemo(
      ui.memo,
      `${ING[id].name}은(는) 최대 ${ING[id].maxCount}번까지!`,
      "다른 재료도 담아보세요",
      true,
    );
  }

  /* ---------- 대기 접시(조리 완료 고기) ---------- */
  function showPending(p, fromRight) {
    state.pending = p;
    const ing = ING[p.id];
    ui.plate.querySelectorAll(".food").forEach((n) => n.remove());
    const w = B.plate.size * 0.78;
    const f = makeFood(ing, p.cook, w);
    f.style.left = px((B.plate.size - w) / 2);
    f.style.top = px(
      (B.plate.size * iratio(C.images.meatPlate) - +f.dataset.h) / 2,
    );
    ui.plate.appendChild(f);
    ui.plate.style.display = "block";
    refreshBins();
    if (fromRight)
      return gsap.fromTo(
        ui.plate,
        { x: mv(760), rotation: 12 },
        {
          x: 0,
          rotation: 0,
          duration: dur(0.7),
          ease: "power3.out",
          onStart: () => SFX.slide(),
        },
      );
  }
  function clearPending() {
    state.pending = null;
    gsap.to(ui.plate, {
      x: mv(80),
      opacity: 0,
      duration: dur(0.3),
      onComplete: () => {
        ui.plate.style.display = "none";
        gsap.set(ui.plate, { x: 0, opacity: 1 });
      },
    });
    refreshBins();
  }

  function defaultMemo() {
    if (state.pending)
      return setMemo(
        ui.memo,
        "구운 고기를 그릇에 담아주세요",
        "접시를 눌러 집게로 집어요",
      );
    if (!state.items.length)
      return setMemo(
        ui.memo,
        "식재료를 눌러 재료를 집어보세요",
        "고기는 웍에서 직접 구워요!",
      );
    setMemo(
      ui.memo,
      "재료를 더 담거나 옮겨보세요",
      "다 담았으면 오른쪽 하단의 종을 눌러요",
    );
  }

  function onResetBowl() {
    if (state.busy || state.scene !== "build" || state.hold) return;
    if (!state.items.length) {
      wiggle(ui.reset);
      return;
    }
    SFX.lid();
    const els = state.items.map((i) => i.el);
    state.items = [];
    gsap.to(els, {
      y: "+=60",
      opacity: 0,
      scale: 0.5,
      stagger: 0.03,
      duration: dur(0.3),
      onComplete: () => els.forEach((e) => e.remove()),
    });
    hop(ui.reset);
    refreshReceipt();
    refreshBins();
    defaultMemo();
  }

  /* ============================================================
   *  2~3. 웍 조리
   * ============================================================ */
  const K = C.cook;
  const cookUI = {};
  const WOK = {}; // 기하 정보
  function buildCook() {
    const sc = SCENES.cook.el;
    el("img", "scene-bg", sc, { alt: "" }).src = isrc(C.images.bgStove);

    // 열기
    cookUI.glow = el("div", "wok-glow", sc);
    const gr = K.wokWidth * 0.62;
    place(cookUI.glow, K.burner.x - gr, K.burner.y - gr, gr * 2, gr * 2);

    // 웍 기하: 원본 pen.png 기준 몸통 중심(506,515) 반지름 467, 몸통 이미지 = 원본(30,10)~(990,1012) 영역
    const bodyScale = K.wokWidth / 960; // 원본 px → 표시 px
    WOK.f = bodyScale;
    WOK.R = 467 * bodyScale;
    WOK.inner = K.wokWidth * K.innerRadius;
    const rig = el("div", "wok-rig", sc);
    const handle = el("img", "wok-handle-img", rig, { alt: "" });
    handle.src = isrc(C.images.wokHandle);
    place(
      handle,
      -106 * bodyScale,
      445 * bodyScale,
      220 * bodyScale,
      576 * bodyScale,
    );
    handle.style.transformOrigin = `${106 * bodyScale}px ${-445 * bodyScale}px`;
    const body = el("img", "wok-body-img", rig, { alt: "웍" });
    body.src = isrc(C.images.wokBody);
    place(
      body,
      -476 * bodyScale,
      -505 * bodyScale,
      960 * bodyScale,
      1002 * bodyScale,
    );
    const grab = el("div", "wok-grab", rig, { "aria-label": "웍 손잡이" });
    place(
      grab,
      -95 * bodyScale,
      560 * bodyScale,
      190 * bodyScale,
      470 * bodyScale,
    );
    Object.assign(cookUI, { rig, handle, body, grab });
    cookUI.food = el("div", "wok-food", sc);

    // 파티클 캔버스
    // 휴대폰은 절반 해상도(무대가 축소되어 보여 차이가 없고, 매 프레임 지우고 그리는 픽셀이 1/4)
    const FXK = finePointer ? 1 : 0.5;
    cookUI.fx = el("canvas", "", sc, {
      id: "cookFx",
      width: Math.round(W * FXK),
      height: Math.round(H * FXK),
    });
    cookUI.fx.style.width = px(W);
    cookUI.fx.style.height = px(H);
    cookUI.ctx = cookUI.fx.getContext("2d");
    cookUI.ctx.scale(FXK, FXK);

    // 결과 접시
    cookUI.plate = el("img", "", sc, {
      alt: "",
      style: {
        position: "absolute",
        filter: "drop-shadow(0 12px 12px rgba(0,0,0,.4))",
      },
    });
    cookUI.plate.src = isrc(C.images.meatPlate);
    WOK.plate = { x: 300, y: 1000, size: 300 };
    place(cookUI.plate, WOK.plate.x - 150, WOK.plate.y - 150, 300);
    sc.insertBefore(cookUI.plate, cookUI.rig); // 접시는 고기 아래에 — 고기가 접시 위로 올라가도록

    // 주문서
    el("div", "ticket-rail", sc);
    const t = el("div", "ticket", sc);
    place(t, K.ticket.x, K.ticket.y);
    t.innerHTML = `<div class="t-head"><span>주문서</span><span id="tNo">#001</span></div>
      <div class="t-name" id="tName">-</div>
      <div class="t-check"><span id="tc1">손잡이를 잡고 흔들기</span><span id="tc2">적당히 익히기 (초록 구간)</span><span id="tc3">조리 완료 누르기</span></div>
      <div class="t-warn" id="tWarn"></div>
      <div class="t-safe">익힘 표시는 게임 연출이며 실제 육류의 안전한 조리 기준이 아닙니다.</div>`;
    cookUI.ticket = t;

    // 익힘 게이지(온도계 + 체크리스트)
    const g = el("div", "gauge", sc);
    place(g, K.gauge.x, K.gauge.y, null, K.gauge.height);
    g.innerHTML = `<div class="gauge-paper"><div class="gauge-title">익힘 체크</div>
      <div class="gauge-tube"><div class="gauge-fill"></div></div><div class="gauge-bulb"></div>
      <div class="gauge-zones">
        <div class="gauge-zone burnt" style="top:0;height:${100 - BURNT_MIN}%">탔어요!</div>
        <div class="gauge-zone good" style="top:${100 - BURNT_MIN}%;height:${BURNT_MIN - RAW_MAX}%">좋아요!</div>
        <div class="gauge-zone raw" style="top:${100 - RAW_MAX}%;height:${RAW_MAX}%">더 익혀요!</div>
      </div>
      <div class="gauge-needle"></div><div class="gauge-pct">0%</div><div class="gauge-lamp"></div></div>`;
    cookUI.gauge = g;
    cookUI.fill = $(".gauge-fill", g);
    cookUI.needle = $(".gauge-needle", g);
    cookUI.pct = $(".gauge-pct", g);
    cookUI.lamp = $(".gauge-lamp", g);
    cookUI.zones = {
      raw: $(".gauge-zone.raw", g),
      good: $(".gauge-zone.good", g),
      burnt: $(".gauge-zone.burnt", g),
    };

    // 버튼
    cookUI.done = el("button", "tape-btn green", sc, { text: "조리 완료 ✔" });
    place(cookUI.done, 1600, 1200);
    cookUI.done.addEventListener("click", finishCook);
    cookUI.cancel = el("button", "tape-btn red", sc, { text: "조리 취소" });
    place(cookUI.cancel, 70, 1230);
    cookUI.cancel.addEventListener("click", cancelCook);
    renderWok({ x: 0, y: 0 }, 0, 0);
  }

  function renderWok(O, tilt, handleLag, squash = 1) {
    const x = K.burner.x + O.x,
      y = K.burner.y + O.y;
    cookUI.rig.style.transform = `translate(${x}px, ${y}px) rotate(${K.wokBaseAngle + tilt}deg) scale(1, ${squash})`;
    cookUI.handle.style.transform = `rotate(${handleLag}deg)`;
    cookUI.food.style.transform = `translate(${x}px, ${y}px)`;
  }

  /* ---------- 웍 안 고기 조각 그림 (생고기 · 잘 익음 · 탐) ----------
   * 제공 이미지를 쓰지 않고 육류별 색 프로필로 Canvas에 직접 그립니다.
   * fat: streak(마블링 줄) · edge(가장자리 지방) · patch(껍질/지방 조각)   */
  const MEAT_LOOK = {
    P닭가슴살: {
      raw: ["#f7cabd", "#e8a597"],
      good: ["#f0d39c", "#d29a57"],
      sear: "#a8642c",
      fat: "#fdeee6",
      fatStyle: "streak",
      fatAmt: 0.12,
    },
    P닭다리살: {
      raw: ["#f1ae9e", "#d98979"],
      good: ["#e6b06c", "#bb763b"],
      sear: "#8c4c20",
      fat: "#f8e4c6",
      fatStyle: "patch",
      fatAmt: 0.55,
    },
    P부채살: {
      raw: ["#cc4650", "#a02c36"],
      good: ["#ad7650", "#7c4c2f"],
      sear: "#4f2c18",
      fat: "#f6e0e0",
      fatStyle: "sinew",
      fatAmt: 0.3,
    },
    P안심: {
      raw: ["#bd3640", "#8f2029"],
      good: ["#a06848", "#704028"],
      sear: "#4a2716",
      fat: "#f2d8d8",
      fatStyle: "streak",
      fatAmt: 0.08,
    },
    P오리고기: {
      raw: ["#ad3740", "#7f2129"],
      good: ["#9e5d38", "#6d3b21"],
      sear: "#43220f",
      fat: "#f7e8d3",
      fatStyle: "edge",
      fatAmt: 0.5,
    },
    P우삼겹: {
      raw: ["#d4545e", "#aa3641"],
      good: ["#b4784b", "#84522f"],
      sear: "#55301a",
      fat: "#fdf0f0",
      fatStyle: "streak",
      fatAmt: 0.95,
    },
    P저당갈비: {
      raw: ["#ab3d36", "#7e2723"],
      good: ["#83421f", "#552610"],
      sear: "#2e150a",
      fat: "#f1d8c9",
      fatStyle: "streak",
      fatAmt: 0.3,
      glaze: true,
    },
  };
  const MEAT_DEFAULT = MEAT_LOOK["P안심"];
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function drawMeatChunk(id, st, seed, w, h) {
    const L = MEAT_LOOK[id] || MEAT_DEFAULT;
    const R = finePointer ? 1.6 : 1.2; // 해상도 배율(휴대폰은 무대가 축소되어 보이므로 낮춰도 선명함)
    const cv = document.createElement("canvas");
    cv.width = Math.round(w * R);
    cv.height = Math.round(h * R);
    cv.style.width = px(w);
    cv.style.height = px(h);
    const g = cv.getContext("2d");
    g.scale(R, R);
    const rnd = seeded(seed);
    const rr = (a, b) => a + rnd() * (b - a);
    // 울퉁불퉁한 조각 외곽선
    const cx = w / 2,
      cy = h / 2,
      rx = w * 0.46,
      ry = h * 0.36;
    const N = 12,
      pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2,
        k = rr(0.68, 1);
      pts.push({ x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k });
    }
    const path = new Path2D();
    const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    let m0 = mid(pts[N - 1], pts[0]);
    path.moveTo(m0.x, m0.y);
    for (let i = 0; i < N; i++) {
      const m = mid(pts[i], pts[(i + 1) % N]);
      path.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
    }
    path.closePath();

    const cols =
      st === "raw" ? L.raw : st === "good" ? L.good : ["#4a2c1a", "#22140b"];
    g.save();
    g.clip(path);
    const grd = g.createRadialGradient(
      cx - rx * 0.25,
      cy - ry * 0.3,
      2,
      cx,
      cy,
      rx * 1.1,
    );
    grd.addColorStop(0, cols[0]);
    grd.addColorStop(1, cols[1]);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);

    // 결 · 지방 (모든 단계에서 같은 위치)
    const fatCol =
      st === "raw"
        ? L.fat
        : st === "good"
          ? "rgba(240,200,120,0.85)"
          : "rgba(90,60,35,0.8)";
    g.strokeStyle = fatCol;
    g.fillStyle = fatCol;
    g.lineCap = "round";
    const nStreak = Math.round(2 + L.fatAmt * 7);
    if (L.fatStyle === "edge") {
      const a = rr(0, Math.PI * 2);
      g.lineWidth = h * 0.2;
      g.beginPath();
      g.ellipse(cx, cy, rx, ry, 0, a, a + rr(1.4, 2.2));
      g.stroke();
    } else if (L.fatStyle === "patch") {
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.ellipse(
          rr(w * 0.2, w * 0.8),
          rr(h * 0.2, h * 0.8),
          rr(w * 0.08, w * 0.18),
          rr(h * 0.06, h * 0.14),
          rr(0, 3),
          0,
          Math.PI * 2,
        );
        g.globalAlpha = 0.75;
        g.fill();
      }
      g.globalAlpha = 1;
    } else if (L.fatStyle === "sinew") {
      g.lineWidth = h * 0.06;
      g.globalAlpha = 0.85;
      g.beginPath();
      g.moveTo(w * 0.08, cy + rr(-8, 8));
      g.bezierCurveTo(
        w * 0.35,
        cy + rr(-20, 20),
        w * 0.65,
        cy + rr(-20, 20),
        w * 0.92,
        cy + rr(-8, 8),
      );
      g.stroke();
      g.globalAlpha = 1;
    }
    for (let i = 0; i < (L.fatStyle === "streak" ? nStreak : 2); i++) {
      g.lineWidth = rr(1.2, 2 + L.fatAmt * 6);
      g.globalAlpha = rr(0.45, 0.9) * (L.fatStyle === "streak" ? 1 : 0.5);
      const y0 = rr(h * 0.1, h * 0.9);
      g.beginPath();
      g.moveTo(rr(-10, w * 0.2), y0);
      g.bezierCurveTo(
        rr(w * 0.2, w * 0.5),
        y0 + rr(-25, 25),
        rr(w * 0.5, w * 0.8),
        y0 + rr(-25, 25),
        rr(w * 0.8, w + 10),
        y0 + rr(-15, 15),
      );
      g.stroke();
    }
    g.globalAlpha = 1;
    // 근섬유 결(옅게)
    g.strokeStyle =
      st === "raw" ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)";
    g.lineWidth = 1;
    for (let i = 0; i < 10; i++) {
      const y0 = rr(0, h);
      g.beginPath();
      g.moveTo(0, y0);
      g.quadraticCurveTo(w / 2, y0 + rr(-10, 10), w, y0 + rr(-6, 6));
      g.stroke();
    }

    if (st === "good") {
      // 시어링 자국 · 가장자리 갈변
      g.fillStyle = L.sear;
      for (let i = 0; i < 16; i++) {
        g.globalAlpha = rr(0.15, 0.45);
        g.beginPath();
        g.ellipse(
          rr(0, w),
          rr(0, h),
          rr(3, 12),
          rr(2, 7),
          rr(0, 3),
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      g.globalAlpha = 0.55;
      g.strokeStyle = L.sear;
      g.lineWidth = h * 0.12;
      g.stroke(path);
      g.globalAlpha = 1;
      if (L.glaze) {
        g.fillStyle = "rgba(60,20,5,0.35)";
        g.fillRect(0, 0, w, h);
      }
    } else if (st === "burnt") {
      // 탄 자국 · 갈라짐 · 재
      g.fillStyle = "#0d0805";
      for (let i = 0; i < 14; i++) {
        g.globalAlpha = rr(0.35, 0.8);
        g.beginPath();
        g.ellipse(
          rr(0, w),
          rr(0, h),
          rr(5, 18),
          rr(3, 10),
          rr(0, 3),
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      g.globalAlpha = 0.9;
      g.strokeStyle = "#050302";
      g.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) {
        let x = rr(0, w),
          y = rr(0, h);
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += rr(-14, 14);
          y += rr(-10, 10);
          g.lineTo(x, y);
        }
        g.stroke();
      }
      g.fillStyle = "rgba(170,160,150,0.55)";
      for (let i = 0; i < 18; i++) {
        g.globalAlpha = rr(0.3, 0.8);
        g.fillRect(rr(0, w), rr(0, h), rr(1, 2.5), rr(1, 2.5));
      }
      g.globalAlpha = 0.8;
      g.strokeStyle = "#050302";
      g.lineWidth = h * 0.12;
      g.stroke(path);
      g.globalAlpha = 1;
    } else {
      // 생고기 촉촉한 광택
      g.fillStyle = "rgba(255,255,255,0.22)";
      g.beginPath();
      g.ellipse(
        cx - rx * 0.3,
        cy - ry * 0.35,
        rx * 0.35,
        ry * 0.18,
        -0.3,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
    // 하이라이트(기름 광택)
    if (st !== "burnt") {
      g.fillStyle =
        st === "good" && L.glaze
          ? "rgba(255,220,170,0.45)"
          : "rgba(255,245,220,0.3)";
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.ellipse(
          rr(w * 0.2, w * 0.8),
          rr(h * 0.15, h * 0.6),
          rr(2, 6),
          rr(1, 3),
          rr(0, 3),
          0,
          Math.PI * 2,
        );
        g.fill();
      }
    }
    g.restore();
    // 외곽선
    g.strokeStyle = st === "raw" ? "rgba(90,20,25,0.35)" : "rgba(30,15,5,0.45)";
    g.lineWidth = 1.5;
    g.stroke(path);
    return cv;
  }
  /*
   * 고기 조각 = 화면에 보이는 캔버스 1개.
   * 생고기 · 잘 익음 · 탐 3단계 그림은 화면 밖 캔버스에 한 번만 그려 두고,
   * 익는 정도가 바뀔 때만 보이는 캔버스에 겹쳐 그립니다.
   * (예전: 조각마다 캔버스 3개 + blur 그림자를 한 레이어에 넣고 매 프레임 그림자를 움직여
   *  휴대폰에서 매 프레임 다시 그리느라 버벅이고, GPU 메모리가 모자라 고기가 사라짐)
   */
  function setPieceDone(f, p) {
    const good = Math.round(smooth(RAW_MAX * 0.35, RAW_MAX + 12, p) * 40) / 40;
    const burnt = Math.round(smooth(BURNT_MIN - 6, 100, p) * 40) / 40;
    if (f.good === good && f.burnt === burnt) return;
    f.good = good;
    f.burnt = burnt;
    const g = f.cv.getContext("2d");
    g.globalAlpha = 1;
    g.clearRect(0, 0, f.cv.width, f.cv.height);
    g.drawImage(f.states.raw, 0, 0);
    if (good > 0) {
      g.globalAlpha = good;
      g.drawImage(f.states.good, 0, 0);
    }
    if (burnt > 0) {
      g.globalAlpha = burnt;
      g.drawImage(f.states.burnt, 0, 0);
    }
    g.globalAlpha = 1;
  }

  function makePieces(ing) {
    cookUI.food.innerHTML = "";
    const pieces = [];
    const n = K.pieces;
    const size = K.pieceSize;
    const ph = size * 0.78;
    const baseSeed = (Math.random() * 1e9) | 0;
    // 그림자는 모두 고기 아래 한 층에(조각마다 별도 요소, blur 필터 없이 그라데이션)
    const shadowLayer = el("div", "meat-shadows", cookUI.food);
    for (let i = 0; i < n; i++) {
      const shadow = el("div", "meat-shadow", shadowLayer, {
        style: { width: px(size * 0.84), height: px(ph * 0.86) },
      });
      const states = {};
      for (const st of ["raw", "good", "burnt"])
        states[st] = drawMeatChunk(ing.id, st, baseSeed + i * 7919, size, ph);
      const cv = document.createElement("canvas");
      cv.className = "meat-piece";
      cv.width = states.raw.width;
      cv.height = states.raw.height;
      cv.style.width = px(size);
      cv.style.height = px(ph);
      cookUI.food.appendChild(cv);
      const f = { cv, states, good: -1, burnt: -1 };
      setPieceDone(f, 0);
      const a = (i / n) * Math.PI * 2;
      pieces.push({
        el: cv,
        food: f,
        shadow,
        h: ph,
        p: { x: Math.cos(a) * 80, y: Math.sin(a) * 60 },
        v: { x: 0, y: 0 },
        z: 520 + i * 70,
        vz: 0,
        rot: rand(0, 360),
        vr: rand(-90, 90),
        r: size * 0.42,
      });
    }
    return pieces;
  }

  function goCook(id) {
    if (state.busy) return;
    const ing = ING[id];
    if (state.pending) {
      wiggle(ui.plate, 1.5);
      return setMemo(
        ui.memo,
        "접시의 고기를 먼저 담아주세요",
        "필요 없으면 쓰레기통에 버려도 돼요",
        true,
      );
    }
    if (countOf(id) >= ing.maxCount) return maxedFeedback(id);
    hop(ui.bins[id]);
    SFX.pick();
    tongsShow(false);
    const ck = {
      id,
      progress: 0,
      credit: 0,
      O: { x: 0, y: 0 },
      V: { x: 0, y: 0 },
      T: { x: 0, y: 0 },
      A: { x: 0, y: 0 },
      drag: null,
      stroke: { dir: null, len: 0 },
      reachedGood: false,
      reachedBurnt: false,
      frozen: false,
      moved: false,
      pieces: makePieces(ing),
      lastScrape: 0,
      energy: 0,
    };
    state.cooking = ck;
    state.ticketNo = (state.ticketNo || 0) + 1;
    $("#tNo").textContent = "#" + String(state.ticketNo).padStart(3, "0");
    $("#tName").textContent = ing.name;
    $("#tWarn").textContent = "";
    ["tc1", "tc2", "tc3"].forEach((i) => $("#" + i).classList.remove("on"));
    cookUI.done.disabled = false;
    cookUI.cancel.disabled = false;
    gsap.set(cookUI.plate, { opacity: 0.0 });
    updateGauge(0);
    renderWok({ x: 0, y: 0 }, 0, 0);
    moveCamera("cook").then(() => {
      gsap.fromTo(
        cookUI.ticket,
        { rotation: -8, y: -40 },
        { rotation: 0, y: 0, duration: dur(0.6), ease: "elastic.out(1,0.5)" },
      );
      gsap.to(cookUI.plate, { opacity: 1, duration: 0.3 });
      SFX.sizzleStart();
    });
    startLoop();
  }

  function updateGauge(p) {
    const tubeTop = 74,
      tubeH = K.gauge.height - 74 - 90;
    cookUI.fill.style.height = `calc(${p}% - ${p * 0.2}px)`;
    const col =
      p < RAW_MAX
        ? "linear-gradient(0deg,#e27b6c,#e9a08c)"
        : p < BURNT_MIN
          ? "linear-gradient(0deg,#e27b6c,#d9a441 40%,#6fa046)"
          : "linear-gradient(0deg,#e27b6c,#d9a441 40%,#6fa046 70%,#3b2a20)";
    cookUI.fill.style.background = col;
    cookUI.needle.style.top = px(tubeTop + (1 - p / 100) * tubeH);
    cookUI.pct.textContent = Math.round(p) + "%";
    const s = doneState(p);
    for (const k in cookUI.zones)
      cookUI.zones[k].classList.toggle("active", k === s);
    cookUI.lamp.classList.toggle("on", s === "good");
  }

  // 손잡이 드래그 → 진행률 크레딧 계산
  function cookDragMove(pt) {
    const ck = state.cooking,
      d = ck.drag;
    const raw = {
      x: d.O0.x + (pt.x - d.p0.x) * 0.8,
      y: d.O0.y + (pt.y - d.p0.y) * 0.8,
    };
    const L = Math.hypot(raw.x, raw.y);
    if (L > K.wokTravel) {
      raw.x *= K.wokTravel / L;
      raw.y *= K.wokTravel / L;
    }
    const dx = raw.x - ck.T.x,
      dy = raw.y - ck.T.y;
    ck.T = raw;
    const step = Math.hypot(dx, dy) / 0.8; // 손잡이 기준 이동량
    if (step < K.jitterPx) return; // 미세한 떨림 무시
    const eff = Math.min(step, K.maxStepPx);
    ck.credit += eff * K.pointsPerPx;
    ck.energy = Math.min(1, ck.energy + eff / 260);
    if (!ck.moved) {
      ck.moved = true;
      $("#tc1").classList.add("on");
    }
    const dir = { x: dx / (step * 0.8), y: dy / (step * 0.8) };
    const st = ck.stroke;
    if (!st.dir) {
      st.dir = dir;
      st.len = step;
    } else {
      const dot = dir.x * st.dir.x + dir.y * st.dir.y;
      if (dot < -0.3) {
        if (st.len >= K.minStrokePx) {
          ck.credit += K.reversalBonus;
          tossPieces(Math.min(1, st.len / 160), st.dir);
        }
        st.dir = dir;
        st.len = step;
      } else {
        st.len += step;
        st.dir = {
          x: st.dir.x * 0.7 + dir.x * 0.3,
          y: st.dir.y * 0.7 + dir.y * 0.3,
        };
        const n = Math.hypot(st.dir.x, st.dir.y) || 1;
        st.dir.x /= n;
        st.dir.y /= n;
      }
    }
    ck.credit = Math.min(ck.credit, K.maxPerSecond * 0.6); // 쌓아둘 수 있는 양 제한
    const now = performance.now();
    if (now - ck.lastScrape > 110) {
      ck.lastScrape = now;
      SFX.scrape(Math.min(1, eff / 30));
    }
  }
  function tossPieces(power, dir) {
    const ck = state.cooking;
    if (!ck || ck.frozen) return;
    let any = false;
    for (const pc of ck.pieces) {
      if (pc.z > 30) continue;
      if (Math.random() < 0.25 + power * 0.6) {
        pc.vz = mv(rand(280, 640) * (0.5 + power * 0.6));
        pc.v.x += dir.x * rand(80, 200) * power;
        pc.v.y += dir.y * rand(80, 200) * power;
        pc.vr += rand(-560, 560) * power;
        any = true;
      }
    }
    if (any) SFX.toss();
  }

  /* 메인 루프 (조리 화면) */
  let rafId = 0,
    lastT = 0;
  const particles = [];
  function startLoop() {
    if (rafId) return;
    lastT = performance.now();
    const tick = (t) => {
      const dt = Math.min(0.033, (t - lastT) / 1000);
      lastT = t;
      if (state.cooking) stepCook(dt);
      stepParticles(dt);
      if (state.cooking || particles.length)
        rafId = requestAnimationFrame(tick);
      else {
        rafId = 0;
        cookUI.ctx.clearRect(0, 0, W, H);
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function stepCook(dt) {
    const ck = state.cooking;
    // 웍 위치: 무게감 있는 스프링
    if (!ck.drag && !ck.frozen) {
      ck.T.x *= 0.9;
      ck.T.y *= 0.9;
    }
    const pv = { x: ck.V.x, y: ck.V.y };
    ck.V.x += ((ck.T.x - ck.O.x) * 260 - ck.V.x * 24) * dt;
    ck.V.y += ((ck.T.y - ck.O.y) * 260 - ck.V.y * 24) * dt;
    ck.O.x += ck.V.x * dt;
    ck.O.y += ck.V.y * dt;
    ck.A.x = (ck.V.x - pv.x) / dt;
    ck.A.y = (ck.V.y - pv.y) / dt;
    const tilt = clamp(ck.V.x * 0.012, -8, 8);
    const lag = clamp(-ck.V.x * 0.007, -5, 5);
    const squash = 1 - clamp(ck.V.y * 0.00012, -0.035, 0.035);
    renderWok(ck.O, mv(tilt), lag, squash);

    // 진행률: 초당 최대치 제한
    if (!ck.frozen) {
      const take = Math.min(ck.credit, K.maxPerSecond * dt);
      ck.credit -= take;
      const prev = ck.progress;
      ck.progress = Math.min(100, ck.progress + take);
      if (prev !== ck.progress) onProgress(ck);
      ck.energy *= Math.pow(0.15, dt);
      SFX.sizzleLevel(0.25 + ck.energy * 0.75, ck.progress >= BURNT_MIN);
    }

    // 고기: 관성
    const R = WOK.inner;
    for (const pc of ck.pieces) {
      if (ck.frozen) {
        renderPiece(pc);
        continue;
      }
      if (pc.z > 0 || pc.vz > 0) {
        pc.vz -= 2400 * dt;
        pc.z += pc.vz * dt;
        pc.p.x += pc.v.x * dt * 0.7;
        pc.p.y += pc.v.y * dt * 0.7;
        if (pc.z <= 0) {
          pc.z = 0;
          if (pc.vz < -500) {
            pc.vz = -pc.vz * 0.22;
          } else pc.vz = 0;
        }
      } else {
        // 웍을 왼쪽으로 밀면 고기는 반대로(관성), 웍의 곡면이 가운데로 되돌림
        const ax = -ck.A.x * 0.85 - pc.p.x * 4 - pc.v.x * 3.4;
        const ay = -ck.A.y * 0.85 - pc.p.y * 4 - pc.v.y * 3.4;
        pc.v.x += ax * dt;
        pc.v.y += ay * dt;
        pc.p.x += pc.v.x * dt;
        pc.p.y += pc.v.y * dt;
      }
      // 웍 내부를 벗어나지 않게
      const lim = R - pc.r;
      const d = Math.hypot(pc.p.x, pc.p.y);
      if (d > lim) {
        const nx = pc.p.x / d,
          ny = pc.p.y / d;
        pc.p.x = nx * lim;
        pc.p.y = ny * lim;
        const vn = pc.v.x * nx + pc.v.y * ny;
        if (vn > 0) {
          pc.v.x -= vn * nx * 1.4;
          pc.v.y -= vn * ny * 1.4;
        }
      }
      // 조각끼리 살짝 밀어내기
      for (const o of ck.pieces) {
        if (o === pc) continue;
        const dx = pc.p.x - o.p.x,
          dy = pc.p.y - o.p.y;
        const dd = Math.hypot(dx, dy) || 1;
        const min = (pc.r + o.r) * 0.86;
        if (dd < min && Math.abs(pc.z - o.z) < 40) {
          const push = (min - dd) * 0.5;
          pc.p.x += (dx / dd) * push;
          pc.p.y += (dy / dd) * push;
        }
      }
      pc.vr *= Math.pow(0.25, dt);
      pc.rot += (pc.vr + pc.v.x * 0.08) * dt;
      renderPiece(pc);
    }

    // 김 · 기름 · 연기
    const burnt = ck.progress >= BURNT_MIN;
    const cx = K.burner.x + ck.O.x,
      cy = K.burner.y + ck.O.y;
    const steamRate = (RM ? 2 : 6) + ck.energy * 14 + (burnt ? 20 : 0);
    if (Math.random() < steamRate * dt)
      spawn("steam", cx + rand(-150, 150), cy + rand(-120, 120), burnt);
    if (!RM && ck.energy > 0.15 && Math.random() < ck.energy * 30 * dt)
      spawn("oil", cx + rand(-200, 200), cy + rand(-160, 160));
    if (burnt && Math.random() < (RM ? 4 : 14) * dt)
      spawn("smoke", cx + rand(-120, 120), cy + rand(-80, 80));
    cookUI.glow.style.opacity =
      0.55 + Math.sin(performance.now() / 160) * 0.08 + ck.energy * 0.3;
  }
  function renderPiece(pc) {
    const s = 1 + pc.z / 700;
    pc.el.style.transform = `translate(${pc.p.x}px, ${pc.p.y - pc.z}px) translate(-50%, -50%) rotate(${pc.rot}deg) scale(${s})`;
    // 그림자: 바닥에 남고, 높이 뜰수록 작고 옅어짐 (transform · opacity 만 바꿔 다시 그리기 없음)
    const ss = s * (1 - Math.min(0.5, pc.z / 900));
    pc.shadow.style.transform = `translate(${pc.p.x + pc.z * 0.15}px, ${pc.p.y - pc.z * 0.05 + pc.h * 0.07}px) translate(-50%, -50%) rotate(${pc.rot}deg) scale(${ss})`;
    pc.shadow.style.opacity = String(1 - Math.min(0.7, pc.z / 600));
  }
  function onProgress(ck) {
    const p = ck.progress;
    for (const pc of ck.pieces) setPieceDone(pc.food, p);
    updateGauge(p);
    if (!ck.reachedGood && p >= RAW_MAX) {
      ck.reachedGood = true;
      SFX.ding();
      $("#tc2").classList.add("on");
      $("#tWarn").textContent = "딱 좋아요! 지금 완료해도 돼요";
      $("#tWarn").style.color = "var(--green-2)";
      gsap.fromTo(
        cookUI.lamp,
        { scale: 1.8 },
        { scale: 1, duration: 0.5, ease: "back.out(3)" },
      );
    }
    if (!ck.reachedBurnt && p >= BURNT_MIN) {
      ck.reachedBurnt = true;
      SFX.warn();
      $("#tc2").classList.remove("on");
      $("#tWarn").textContent = "고기가 탔어요!";
      $("#tWarn").style.color = "var(--warn)";
      gsap.to(cookUI.ticket, {
        keyframes: [
          { rotation: -mv(4) },
          { rotation: mv(4) },
          { rotation: -mv(3) },
          { rotation: mv(2) },
          { rotation: 0 },
        ],
        duration: 0.5,
        repeat: RM ? 0 : 3,
        repeatDelay: 0.6,
      });
    }
  }

  function spawn(type, x, y, dark) {
    if (particles.length > 160) return;
    if (type === "steam")
      particles.push({
        type,
        x,
        y,
        vx: rand(-14, 14),
        vy: rand(-70, -40),
        r: rand(22, 46),
        life: 0,
        max: rand(1.6, 2.6),
        dark,
      });
    else if (type === "smoke")
      particles.push({
        type,
        x,
        y,
        vx: rand(-20, 20),
        vy: rand(-110, -60),
        r: rand(40, 80),
        life: 0,
        max: rand(2.2, 3.4),
      });
    else
      particles.push({
        type,
        x,
        y,
        vx: rand(-260, 260),
        vy: rand(-520, -240),
        r: rand(2, 4.5),
        life: 0,
        max: rand(0.35, 0.6),
      });
  }
  function stepParticles(dt) {
    const g = cookUI.ctx;
    if (!g) return;
    g.clearRect(0, 0, W, H);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life > p.max) {
        particles.splice(i, 1);
        continue;
      }
      const k = p.life / p.max;
      if (p.type === "oil") {
        p.vy += 1500 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        g.fillStyle = `rgba(255, 214, 120, ${1 - k})`;
        g.beginPath();
        g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        g.fill();
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const r = p.r * (1 + k * 1.8);
        const a = (p.type === "smoke" ? 0.42 : 0.22) * Math.sin(Math.PI * k);
        const col =
          p.type === "smoke"
            ? "60,58,56"
            : p.dark
              ? "190,190,190"
              : "255,255,255";
        // 미리 그린 그라데이션 원을 투명도만 바꿔 찍기(매 프레임 그라데이션 생성 X)
        g.globalAlpha = a;
        g.drawImage(puffSprite(col), p.x - r, p.y - r, r * 2, r * 2);
        g.globalAlpha = 1;
      }
    }
  }
  const PUFF = {};
  function puffSprite(col) {
    if (PUFF[col]) return PUFF[col];
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, `rgba(${col},1)`);
    grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return (PUFF[col] = c);
  }

  async function finishCook() {
    const ck = state.cooking;
    if (!ck || ck.frozen || state.busy) return;
    ck.frozen = true;
    ck.drag = null;
    cookUI.done.disabled = true;
    cookUI.cancel.disabled = true;
    const p = Math.round(ck.progress);
    const cook = { progress: p, state: doneState(p) };
    $("#tc3").classList.add("on");
    $("#tWarn").textContent = `조리 완료 — ${DONE_LABEL[cook.state]}`;
    $("#tWarn").style.color =
      cook.state === "good" ? "var(--green-2)" : "var(--warn)";
    gsap.killTweensOf(cookUI.ticket);
    gsap.fromTo(
      cookUI.ticket,
      { scale: 1.06 },
      { scale: 1, rotation: 0, duration: 0.4, ease: "back.out(3)" },
    );
    SFX.cookDone();
    SFX.sizzleStop();
    // 고기를 접시로
    ck.T = { x: 0, y: 0 };
    const tx = WOK.plate.x - K.burner.x - ck.O.x,
      ty = WOK.plate.y - K.burner.y - ck.O.y;
    await Promise.all(
      ck.pieces.map(
        (pc, i) =>
          new Promise((res) => {
            gsap
              .timeline({ delay: i * 0.06, onComplete: res })
              .to(
                pc.p,
                {
                  x: tx + rand(-50, 50),
                  y: ty + rand(-40, 40),
                  duration: dur(0.55),
                  ease: "power1.inOut",
                },
                0,
              )
              .to(
                pc,
                {
                  keyframes: [
                    { z: mv(260), duration: dur(0.28), ease: "power2.out" },
                    { z: 0, duration: dur(0.27), ease: "power2.in" },
                  ],
                  rot: pc.rot + rand(-180, 180),
                },
                0,
              );
          }),
      ),
    );
    SFX.drop();
    await wait(dur(0.35));
    state.cooking = null;
    await moveCamera("build");
    cookUI.food.innerHTML = "";
    await showPending({ id: ck.id, cook }, true);
    // 집게로 고기를 든 상태로 복귀
    tongsShow(true);
    tongsTo(B.plate.x + 160, B.plate.y - 260);
    await tongsGlide(B.plate.x, B.plate.y, 0.3);
    startHold(
      { source: "plate", id: ck.id, cook },
      { x: B.plate.x, y: B.plate.y },
      null,
    );
    state.hold.mode = "click";
    setMemo(
      ui.memo,
      "구운 고기를 그릇에 놓아주세요",
      finePointer
        ? "원하는 자리를 누르면 내려놓아요"
        : "그릇에서 원하는 자리를 눌러요",
    );
  }

  async function cancelCook() {
    const ck = state.cooking;
    if (!ck || state.busy) return;
    ck.frozen = true;
    SFX.sizzleStop();
    state.cooking = null;
    await moveCamera("build");
    cookUI.food.innerHTML = "";
    if (finePointer) tongsShow(true);
    setMemo(ui.memo, "조리를 취소했어요", "포케는 그대로 있어요");
  }

  /* ============================================================
   *  5. 사이드 메뉴 · 트레이
   * ============================================================ */
  const sideUI = {};
  function buildSide() {
    const sc = SCENES.side.el;
    el("img", "scene-bg", sc, { alt: "" }).src = isrc(C.images.bgKitchen);
    const wall = el("div", "pickup-wall", sc);
    el("img", "", wall, { alt: "" }).src = isrc(C.images.logo);
    el("span", "", wall, { text: "PICK UP" });

    const sh = C.sides.shelf;
    const shelf = el("div", "shelf", sc);
    place(shelf, sh.x, sh.y, sh.width, sh.height);
    el("div", "shelf-board", shelf);
    sideUI.items = {};
    const n = window.SIDES.length;
    const slot = sh.width / n;
    window.SIDES.forEach((s, i) => {
      const r = iratio(s.image);
      let h = (s.shot === "front" ? 330 : 250) * (s.scale || 1);
      let w = h / r;
      if (w > slot - 60) {
        w = slot - 60;
        h = w * r;
      }
      const b = el("button", "side-item", shelf, {
        "aria-label": s.name,
        "aria-pressed": "false",
      });
      b.style.left = px(slot * i + (slot - w) / 2);
      b.style.width = px(w);
      b.style.height = px(h);
      b.style.bottom = px(s.shot === "front" ? 34 : 60);
      el("img", "", b, { alt: "" }).src = isrc(s.image);
      el("span", "tape", b, { text: s.name });
      b.addEventListener("click", () => toggleSide(s.id));
      if (finePointer) {
        b.addEventListener("pointerenter", () =>
          gsap.to(b, { y: -mv(10), duration: 0.2 }),
        );
        b.addEventListener("pointerleave", () =>
          gsap.to(b, { y: 0, duration: 0.25 }),
        );
      }
      sideUI.items[s.id] = b;
    });

    const tr = C.sides.tray;
    sideUI.tray = makeTray(sc, tr);
    sideUI.memo = makeMemo(sc, { x: 1730, y: 690, width: 300 });
    sideUI.memo.style.fontSize = "36px";
    setMemo(sideUI.memo, "사이드를 골라 트레이에 올려요", "없어도 괜찮아요");
    sideUI.prev = el("button", "tape-btn", sc, { text: "← 재료 수정" });
    place(sideUI.prev, 40, 1240);
    sideUI.prev.addEventListener("click", backToBuild);
    sideUI.next = el("button", "tape-btn green", sc, { text: "서빙하기 →" });
    place(sideUI.next, 1730, 1230);
    sideUI.next.addEventListener("click", goResult);
  }

  // 용지 이미지 비율에 맞춰 주어진 영역 안에 가장 크게 들어가는 트레이 크기(가운데 정렬)
  function fitTray(r) {
    const ratio = hasImg(C.images.tray)
      ? iratio(C.images.tray)
      : hasImg(C.images.trayPaper)
        ? iratio(C.images.trayPaper)
        : r.height / r.width;
    const k = C.trayInset * 2; // 폭 대비 테두리
    // 트레이 높이 = 용지높이 + 테두리 = (w - k*w) * ratio + k*w
    const hPerW = hasImg(C.images.tray) ? ratio : (1 - k) * ratio + k;
    let w = r.width,
      h = w * hPerW;
    if (h > r.height) {
      h = r.height;
      w = h / hPerW;
    }
    return {
      x: r.x + (r.width - w) / 2,
      y: r.y + (r.height - h) / 2,
      width: w,
      height: h,
    };
  }
  function makeTray(parent, area) {
    const r = fitTray(area);
    const t = el("div", "tray", parent);
    place(t, r.x, r.y, r.width, r.height);
    if (hasImg(C.images.tray))
      el("img", "", t, {
        alt: "",
        style: {
          position: "absolute",
          inset: "0",
          width: "100%",
          height: "100%",
        },
      }).src = isrc(C.images.tray);
    else {
      el("div", "tray-body", t);
      const paper = el("div", "tray-paper", t);
      paper.style.inset = px(r.width * C.trayInset);
      if (hasImg(C.images.trayPaper))
        paper.style.backgroundImage = `url("${isrc(C.images.trayPaper)}")`;
    }
    const items = el("div", "tray-items", t);
    return { el: t, items, w: r.width, h: r.height, nodes: {} };
  }

  /*
   * 트레이 자동 배치 — 크기 고정 슬롯 방식
   * 음료(traySize 1)는 몇 개를 담아도 같은 크기(트레이 폭의 TRAY_DRINK), 카사바칩(traySize 2)은 음료의 2배.
   * 모든 값이 트레이 폭 기준 비율이라 픽업대 트레이와 결과 트레이에서 크기·위치가 같습니다.
   *   ┌──────────┬───────────┐
   *   │   포케    │ 음료 음료  │  ← 음료 1·2
   *   │          │  카사바칩  │  ← 큰 사이드(없으면 음료 3·4)
   *   │ 음료 음료 │           │  ← 음료 3·4(카사바칩이 있을 때)
   *   └──────────┴───────────┘
   */
  const TRAY_DRINK = 0.181; // 음료 1개 폭(트레이 폭 대비)
  const trayImg = (s) =>
    s.trayImage && hasImg(s.trayImage) ? s.trayImage : s.image;
  function layoutTray(w, h, sideIds) {
    const pad = Math.min(w, h) * 0.075;
    const iw = w - pad * 2,
      ih = h - pad * 2;
    const out = { poke: null, items: [] };
    const sides = sideIds.map((id) => SIDE[id]);
    if (!sides.length) {
      const d = Math.min(iw, ih) * 0.98;
      out.poke = { x: w / 2 - d / 2, y: h / 2 - d / 2, d };
      return out;
    }
    const u = TRAY_DRINK * w; // 음료 크기
    const gap = 0.015 * w;
    const big = sides.filter((s) => (s.traySize || 1) > 1);
    const small = sides.filter((s) => (s.traySize || 1) <= 1);
    const colW = 2 * u + gap; // 오른쪽 열 폭(음료 2개)
    // 슬롯 채우기: 오른쪽 위 2칸 → (큰 사이드 없으면) 오른쪽 아래 2칸 → 포케 아래 2칸
    const rightTop = small.slice(0, 2);
    const rest = small.slice(2);
    const rightLow = big.length ? [] : rest;
    const leftLow = big.length ? rest : [];
    // 포케: 왼쪽 열. 아래 음료가 있으면 위로 붙이고, 없으면 세로 가운데
    const d = Math.min(ih - (u + gap), iw - colW - gap * 2);
    const leftW = Math.max(d, colW);
    const x0 = pad + (iw - (leftW + gap * 2 + colW)) / 2; // 전체를 가로 가운데 정렬
    const rx = x0 + leftW + gap * 2;
    const pokeY = leftLow.length ? pad : pad + (ih - d) / 2;
    out.poke = { x: x0 + (leftW - d) / 2, y: pokeY, d };
    const put = (s, cx, top) => {
      const size = u * (s.traySize || 1);
      const ratio = iratio(trayImg(s));
      let iwid = size,
        ihgt = size * ratio;
      if (ihgt > size) {
        ihgt = size;
        iwid = size / ratio;
      }
      out.items.push({ id: s.id, shot: "top", x: cx - iwid / 2, y: top + (size - ihgt) / 2, w: iwid, h: ihgt });
      return size;
    };
    const row = (list, left, width, top) => {
      // 한 줄 가운데 정렬(음료 1개면 열 가운데)
      const tw = list.length * u + (list.length - 1) * gap;
      list.forEach((s, i) => put(s, left + (width - tw) / 2 + u / 2 + i * (u + gap), top));
    };
    // 오른쪽 열 전체 높이를 계산해 세로 가운데 정렬
    const bigH = big.reduce((a, s) => a + u * (s.traySize || 1) + gap, 0);
    const colH = (rightTop.length ? u + gap : 0) + (rightLow.length ? u + gap : 0) + bigH - gap;
    let y = pad + Math.max(0, (ih - colH) / 2);
    if (rightTop.length) { row(rightTop, rx, colW, y); y += u + gap; }
    if (rightLow.length) { row(rightLow, rx, colW, y); y += u + gap; }
    for (const s of big) y += put(s, rx + colW / 2, y) + gap;
    if (leftLow.length) row(leftLow, x0, leftW, pokeY + d + gap);
    return out;
  }

  function renderTray(tray, animateFrom) {
    const L = layoutTray(tray.w, tray.h, state.sides);
    // 포케
    let pk = tray.nodes.poke;
    if (!pk) {
      pk = el("div", "t-poke", tray.items);
      tray.nodes.poke = pk;
      place(pk, L.poke.x, L.poke.y, L.poke.d, L.poke.d);
    }
    const pc = pokeCanvas(Math.round(L.poke.d * 1.2));
    pk.innerHTML = "";
    pk.appendChild(pc);
    gsap.to(pk, {
      left: L.poke.x,
      top: L.poke.y,
      width: L.poke.d,
      height: L.poke.d,
      duration: dur(0.4),
      ease: "power2.out",
    });
    // 사이드
    const keep = new Set(L.items.map((i) => i.id));
    for (const id in tray.nodes) {
      if (id === "poke" || keep.has(id)) continue;
      const n = tray.nodes[id];
      delete tray.nodes[id];
      gsap.to(n, {
        opacity: 0,
        scale: 0.6,
        duration: dur(0.25),
        onComplete: () => n.remove(),
      });
    }
    for (const it of L.items) {
      let n = tray.nodes[it.id];
      if (!n) {
        n = el("button", `t-side t-${it.shot}`, tray.items, {
          "aria-label": SIDE[it.id].name + " 빼기",
        });
        el("img", "", n, { alt: "" }).src = isrc(trayImg(SIDE[it.id]));
        n.addEventListener("click", () => toggleSide(it.id));
        tray.nodes[it.id] = n;
        place(n, it.x, it.y, it.w, it.h);
        if (animateFrom && animateFrom.id === it.id) {
          const tr = tray.el.getBoundingClientRect();
          const fx = (animateFrom.rect.left - tr.left) / S,
            fy = (animateFrom.rect.top - tr.top) / S;
          gsap.from(n, {
            x: fx - it.x,
            y: fy - it.y,
            scale: animateFrom.rect.width / S / it.w,
            duration: dur(0.6),
            ease: "power3.inOut",
            onComplete: () => SFX.place(),
          });
        }
      } else {
        gsap.to(n, {
          left: it.x,
          top: it.y,
          width: it.w,
          height: it.h,
          duration: dur(0.4),
          ease: "power2.out",
        });
      }
    }
  }

  function toggleSide(id) {
    if (state.busy || state.scene !== "side") return;
    const b = sideUI.items[id];
    const i = state.sides.indexOf(id);
    if (i >= 0) {
      state.sides.splice(i, 1);
      b.classList.remove("taken");
      b.setAttribute("aria-pressed", "false");
      SFX.click();
      renderTray(sideUI.tray);
    } else {
      state.sides.push(id);
      b.classList.add("taken");
      b.setAttribute("aria-pressed", "true");
      SFX.pick();
      renderTray(sideUI.tray, {
        id,
        rect: b.querySelector("img").getBoundingClientRect(),
      });
    }
    setMemo(
      sideUI.memo,
      state.sides.length
        ? `${state.sides.length}개 담았어요`
        : "사이드를 골라 트레이에 올려요",
      state.sides.length ? "다시 누르면 빠져요" : "없어도 괜찮아요",
    );
  }

  async function onComplete() {
    if (state.busy || state.scene !== "build") return;
    if (state.hold) return;
    if (state.pending) {
      wiggle(ui.plate, 1.5);
      return setMemo(
        ui.memo,
        "접시의 고기를 먼저 담아주세요",
        "필요 없으면 쓰레기통에 버려요",
        true,
      );
    }
    if (!state.items.length) {
      wiggle(ui.complete);
      return setMemo(
        ui.memo,
        "재료를 하나 이상 담아주세요",
        "식재료를 눌러 시작해요",
        true,
      );
    }
    state.busy = true;
    tongsShow(false);
    SFX.complete();
    // 클로슈가 그릇을 덮었다가 픽업대로
    const r = ui.complete.getBoundingClientRect();
    const cw = r.width / S;
    const tl = gsap.timeline();
    tl.to(ui.complete, {
      x: B.bowl.x - B.complete.x,
      y: B.bowl.y - B.complete.y - 40,
      scale: (B.bowl.size * 0.9) / cw,
      duration: dur(0.55),
      ease: "power2.inOut",
    }).to(ui.complete, { y: "+=40", duration: dur(0.15), ease: "power2.in" });
    await tl;
    renderTray(sideUI.tray);
    await moveCamera("side");
    gsap.set(ui.complete, { x: 0, y: 0, scale: 1 });
    gsap.from(sideUI.tray.el, { y: mv(60), opacity: 0, duration: dur(0.5) });
  }

  function backToBuild() {
    if (state.busy) return;
    moveCamera("build").then(() => {
      if (finePointer) tongsShow(true);
      defaultMemo();
    });
  }

  /* ============================================================
   *  6. 결과 — 서빙 트레이
   * ============================================================ */
  const resUI = {};
  function buildResult() {
    const sc = SCENES.result.el;
    el("img", "scene-bg", sc, { alt: "" }).src = isrc(C.images.bgKitchen);
    resUI.title = el("div", "result-title", sc, {
      html: "나만의 포케<small>YOUNGKCAL POKE · 서빙 완료</small>",
    });
    resUI.tray = makeTray(sc, C.result.tray);
    const rr = C.result.receipt;
    const rw = el("div", "result-receipt", sc);
    place(rw, rr.x, rr.y, rr.width);
    resUI.receiptWrap = rw;
    const btns = el("div", "result-btns", sc);
    const defs = [
      ["save", C.images.btnSave, "이미지 저장하기", saveImage],
      ["share", C.images.btnShare, "포케 자랑하기", sharePoke],
      ["restart", C.images.btnRestart, "다시 만들기", restart],
      ["honor", C.images.btnHonor, "명예의 포케 전당", openHonor],
    ];
    // 4개 버튼 세로 길이를 동일하게: 높이 고정, 폭은 각 이미지 비율대로
    const RB = C.result.buttons;
    let bx = RB.x;
    resUI.btns = {};
    for (const [k, img, label, fn] of defs) {
      const b = el("button", "img-btn", btns, { "aria-label": label });
      const w = RB.height / iratio(img);
      place(b, bx, RB.y, w, RB.height);
      bx += w + RB.gap;
      el("img", "", b, { alt: "" }).src = isrc(img);
      b.addEventListener("click", () => {
        SFX.click();
        fn();
      });
      resUI.btns[k] = b;
    }
  }

  function resultReceiptHTML() {
    const agg = aggregate();
    const now = new Date();
    const d = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const lines = [...agg.values()]
      .map(
        (r) =>
          `<div class="r-line"><span class="n">${ING[r.id].name}</span><span class="q">x${r.qty}</span></div>`,
      )
      .join("");
    const meats = state.items.filter((i) => i.cook);
    const meatLines = meats.length
      ? meats
          .map(
            (m) =>
              `<div class="r-line"><span class="n">${ING[m.id].name}</span><span class="tag ${m.cook.state === "good" ? "good" : ""}">${DONE_LABEL[m.cook.state]} ${m.cook.progress}%</span></div>`,
          )
          .join("")
      : `<div class="r-empty">구운 고기 없음</div>`;
    const sides = state.sides.length
      ? state.sides
          .map(
            (s) =>
              `<div class="r-line"><span class="n">${SIDE[s].name}</span><span class="q">x1</span></div>`,
          )
          .join("")
      : `<div class="r-empty">사이드 없음</div>`;
    return `<h4>영칼로리포케 영수증</h4><div class="r-sub">${d} · 주문 #${String(state.ticketNo || 0).padStart(3, "0")}</div><hr>
      <div><b>사용한 재료</b></div>${lines}<hr>
      <div><b>육류 조리 결과</b></div>${meatLines}<hr>
      <div><b>사이드 메뉴</b></div>${sides}<hr>
      <div><b>영양성분 (추정)</b></div><div class="r-nut">${nutritionHTML(nutritionTotals())}</div>
      <div class="r-note">${window.NUTRITION_NOTICE} 기본 야채 · 사이드 메뉴는 합산하지 않았어요.</div>`;
  }

  async function goResult() {
    if (state.busy || state.scene !== "side") return;
    // 결과 구성
    for (const k in resUI.tray.nodes) resUI.tray.nodes[k].remove();
    resUI.tray.nodes = {};
    resUI.receiptWrap.innerHTML = "";
    const clip = el("div", "receipt-clip", resUI.receiptWrap, {
      style: { margin: "0", maxHeight: "1280px" },
    });
    const rc = el("div", "receipt", clip, { html: resultReceiptHTML() });
    gsap.set([resUI.tray.el, resUI.title, ...Object.values(resUI.btns)], {
      clearProps: "transform,opacity",
    });
    gsap.set(resUI.tray.el, { x: -1600 });
    gsap.set(resUI.title, { y: -300 });
    gsap.set(clip, { height: 0 });
    gsap.set(Object.values(resUI.btns), { opacity: 0, y: 40 });
    await moveCamera("result");
    state.busy = true;
    SFX.slide();
    await gsap.to(resUI.tray.el, {
      x: 0,
      duration: dur(0.9),
      ease: "power3.out",
    });
    const L = layoutTray(resUI.tray.w, resUI.tray.h, state.sides);
    const pk = el("div", "t-poke", resUI.tray.items);
    place(pk, L.poke.x, L.poke.y, L.poke.d, L.poke.d);
    pk.appendChild(pokeCanvas(Math.round(L.poke.d * 1.2)));
    resUI.tray.nodes.poke = pk;
    await gsap.from(pk, {
      y: -mv(140),
      scale: 1.12,
      opacity: 0,
      duration: dur(0.45),
      ease: "power2.in",
      onComplete: () => SFX.drop(),
    });
    for (const it of L.items) {
      const n = el("div", `t-side t-${it.shot}`, resUI.tray.items);
      el("img", "", n, { alt: "" }).src = isrc(trayImg(SIDE[it.id]));
      place(n, it.x, it.y, it.w, it.h);
      resUI.tray.nodes[it.id] = n;
      await gsap.from(n, {
        y: -mv(120),
        opacity: 0,
        duration: dur(0.32),
        ease: "power2.in",
        onComplete: () => SFX.place(),
      });
    }
    gsap.to(resUI.title, {
      y: 0,
      rotation: -2,
      duration: dur(0.6),
      ease: "back.out(1.6)",
    });
    SFX.receipt();
    gsap.to(clip, {
      height: () => Math.min(rc.scrollHeight + 20, 1280),
      duration: dur(1.2),
      ease: "steps(14)",
      onComplete: () => {
        clip.style.height = "auto";
        clip.style.overflowY = "auto";
        clip.style.touchAction = "pan-y";
      },
    });
    await wait(dur(0.6));
    gsap.to(Object.values(resUI.btns), {
      opacity: 1,
      y: 0,
      stagger: 0.08,
      duration: dur(0.35),
      ease: "back.out(2)",
    });
    SFX.fanfare();
    state.busy = false;
  }

  /* ============================================================
   *  포케 합성 (Canvas) — 트레이 · 저장 이미지 공용
   * ============================================================ */
  const canFilter = (() => {
    try {
      const g = document.createElement("canvas").getContext("2d");
      return typeof g.filter === "string";
    } catch (e) {
      return false;
    }
  })();
  const FILTER_RAW = "saturate(0.55) brightness(1.28) contrast(0.82)";
  const FILTER_BURNT =
    "brightness(0.55) contrast(1.3) saturate(0.8) sepia(0.45)";
  let tintCanvas = null;
  function drawImageFiltered(g, img, x, y, w, h, filter, tint) {
    if (canFilter) {
      g.filter = filter;
      g.drawImage(img, x, y, w, h);
      g.filter = "none";
      return;
    }
    // Safari 등 filter 미지원: 색 덧칠로 근사
    // 캔버스를 매번 새로 만들면 iOS 캔버스 메모리 한도를 넘어 탭이 튕기므로 하나를 재사용
    const c = tintCanvas || (tintCanvas = document.createElement("canvas"));
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const o = c.getContext("2d");
    o.globalCompositeOperation = "source-over";
    o.drawImage(img, 0, 0, c.width, c.height);
    o.globalCompositeOperation = "source-atop";
    o.fillStyle = tint;
    o.fillRect(0, 0, c.width, c.height);
    g.drawImage(c, x, y, w, h);
  }
  function drawFood(g, ing, cook, w) {
    const h = w * iratio(ing.portionImage);
    const img = IMG[ing.portionImage].img;
    g.drawImage(img, -w / 2, -h / 2, w, h);
    if (!ing.needsCook || !cook) return;
    const wt = doneWeights(cook.progress);
    g.shadowColor = "transparent";
    const ci = ing.cookImages || {};
    if (wt.raw > 0.01) {
      g.globalAlpha = wt.raw;
      if (hasImg(ci.raw)) g.drawImage(IMG[ci.raw].img, -w / 2, -h / 2, w, h);
      else
        drawImageFiltered(
          g,
          img,
          -w / 2,
          -h / 2,
          w,
          h,
          FILTER_RAW,
          "rgba(240,150,150,0.45)",
        );
    }
    if (wt.burnt > 0.01) {
      g.globalAlpha = wt.burnt;
      if (hasImg(ci.burnt))
        g.drawImage(IMG[ci.burnt].img, -w / 2, -h / 2, w, h);
      else
        drawImageFiltered(
          g,
          img,
          -w / 2,
          -h / 2,
          w,
          h,
          FILTER_BURNT,
          "rgba(40,24,12,0.5)",
        );
    }
    g.globalAlpha = 1;
  }
  function drawPoke(g, cx, cy, d) {
    const bowl = IMG[C.images.bowl];
    const bh = d * (bowl.h / bowl.w);
    g.save();
    g.shadowColor = "rgba(0,0,0,0.35)";
    g.shadowBlur = d * 0.04;
    g.shadowOffsetY = d * 0.025;
    g.drawImage(bowl.img, cx - d / 2, cy - bh / 2, d, bh);
    g.restore();
    const k = d / B.bowl.size;
    const sizeK = d / BOWL_REF;
    const items = [...state.items].sort((a, b) => a.z - b.z);
    for (const it of items) {
      const ing = ING[it.id];
      g.save();
      g.translate(cx + it.x * k, cy + it.y * k);
      g.rotate((it.rot * Math.PI) / 180);
      g.shadowColor = "rgba(0,0,0,0.3)";
      g.shadowBlur = 10 * k;
      g.shadowOffsetY = 6 * k;
      drawFood(g, ing, it.cook, ing.bowlWidth * sizeK);
      g.restore();
    }
  }
  function pokeCanvas(size) {
    const c = document.createElement("canvas");
    const bowl = IMG[C.images.bowl];
    c.width = size;
    c.height = Math.round(size * (bowl.h / bowl.w));
    drawPoke(c.getContext("2d"), size / 2, c.height / 2, size * 0.96);
    return c;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function drawTray(g, x, y, w, h) {
    if (hasImg(C.images.tray)) {
      g.drawImage(IMG[C.images.tray].img, x, y, w, h);
      return;
    }
    g.save();
    g.shadowColor = "rgba(0,0,0,0.5)";
    g.shadowBlur = 40;
    g.shadowOffsetY = 24;
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    gr.addColorStop(0, "#3b3f3a");
    gr.addColorStop(0.6, "#232622");
    gr.addColorStop(1, "#191b18");
    g.fillStyle = gr;
    roundRect(g, x, y, w, h, 34);
    g.fill();
    g.restore();
    const ins = w * C.trayInset;
    g.fillStyle = "#efe4cc";
    roundRect(g, x + ins, y + ins, w - ins * 2, h - ins * 2, 10);
    g.fill();
    if (hasImg(C.images.trayPaper)) {
      g.save();
      roundRect(g, x + ins, y + ins, w - ins * 2, h - ins * 2, 10);
      g.clip();
      g.drawImage(
        IMG[C.images.trayPaper].img,
        x + ins,
        y + ins,
        w - ins * 2,
        h - ins * 2,
      );
      g.restore();
      return;
    }
    g.save();
    roundRect(g, x + ins, y + ins, w - ins * 2, h - ins * 2, 10);
    g.clip();
    g.strokeStyle = "rgba(39,61,29,0.07)";
    g.lineWidth = 2;
    for (let i = -h; i < w; i += 22) {
      g.beginPath();
      g.moveTo(x + i, y + h);
      g.lineTo(x + i + h, y);
      g.stroke();
    }
    g.restore();
  }

  async function buildSaveCanvas() {
    await document.fonts.ready;
    const SW = C.saveImage.width,
      SH = C.saveImage.height;
    const c = document.createElement("canvas");
    c.width = SW;
    c.height = SH;
    const g = c.getContext("2d");
    // 배경: 스테인리스 조리대
    const bg = IMG[C.images.bgKitchen];
    if (bg && bg.ok) {
      const s = Math.max(SW / bg.w, SH / bg.h);
      g.drawImage(
        bg.img,
        (SW - bg.w * s) / 2,
        (SH - bg.h * s) / 2,
        bg.w * s,
        bg.h * s,
      );
    } else {
      g.fillStyle = "#b9bdc1";
      g.fillRect(0, 0, SW, SH);
    }
    // 타이틀 메모
    g.save();
    g.translate(SW / 2, 120);
    g.rotate(-0.025);
    g.shadowColor = "rgba(0,0,0,0.3)";
    g.shadowBlur = 18;
    g.shadowOffsetY = 8;
    g.fillStyle = "#fffdf6";
    g.fillRect(-300, -82, 600, 164);
    g.shadowColor = "transparent";
    g.fillStyle = "#273d1d";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "110px 'Nanum Pen Script', cursive";
    g.fillText("나만의 포케", 0, -6);
    g.restore();
    // 트레이
    const TR = fitTray({ x: 40, y: 250, width: SW - 80, height: 800 });
    const tx = TR.x,
      ty = TR.y,
      tw = TR.width,
      th = TR.height;
    drawTray(g, tx, ty, tw, th);
    const L = layoutTray(tw, th, state.sides);
    drawPoke(
      g,
      tx + L.poke.x + L.poke.d / 2,
      ty + L.poke.y + L.poke.d / 2,
      L.poke.d,
    );
    for (const it of L.items) {
      g.save();
      g.shadowColor = "rgba(0,0,0,0.35)";
      g.shadowBlur = 16;
      g.shadowOffsetY = 10;
      g.drawImage(
        IMG[trayImg(SIDE[it.id])].img,
        tx + it.x,
        ty + it.y,
        it.w,
        it.h,
      );
      g.restore();
    }
    // 하단 영수증 띠
    const t = nutritionTotals();
    g.save();
    g.shadowColor = "rgba(0,0,0,0.25)";
    g.shadowBlur = 14;
    g.shadowOffsetY = 6;
    g.fillStyle = "#fbf8ef";
    g.fillRect(60, 1092, SW - 120, 200);
    g.restore();
    g.fillStyle = "#222";
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = "bold 30px 'Nanum Gothic Coding', monospace";
    g.fillText(
      `단백질 ${fmt(t.protein)}g · ${fmt(t.calories, 0)}kcal`,
      90,
      1142,
    );
    g.font = "22px 'Nanum Gothic Coding', monospace";
    const names = [...aggregate().values()]
      .map((r) => ING[r.id].name + (r.qty > 1 ? `×${r.qty}` : ""))
      .join(", ");
    wrapText(g, names, 90, 1180, SW - 180, 30, 2);
    g.fillStyle = "#777";
    g.font = "16px 'Nanum Gothic Coding', monospace";
    g.fillText(window.NUTRITION_NOTICE, 90, 1270);
    // 로고
    const lg = IMG[C.images.logo];
    if (lg && lg.ok) {
      const lw = 260,
        lh = lw * (lg.h / lg.w);
      g.drawImage(lg.img, SW / 2 - lw / 2, SH - lh - 22, lw, lh);
    }
    return c;
  }
  function wrapText(g, text, x, y, maxW, lh, maxLines) {
    const words = text.split(" ");
    let line = "",
      n = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line + words[i] + " ";
      if (g.measureText(test).width > maxW && line) {
        g.fillText(line, x, y);
        y += lh;
        line = words[i] + " ";
        if (++n >= maxLines - 1) {
          line = words.slice(i).join(" ");
          break;
        }
      } else line = test;
    }
    let out = line.trim();
    while (g.measureText(out).width > maxW && out.length > 1)
      out = out.slice(0, -2) + "…";
    g.fillText(out, x, y);
  }
  const toBlob = (c) => new Promise((r) => c.toBlob(r, "image/png"));
  function download(blob) {
    const a = $("#downloadLink");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = C.saveImage.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function saveImage() {
    hudNote("나만의 포케 사진을 찍는 중…");
    try {
      const c = await buildSaveCanvas();
      download(await toBlob(c));
      hudNote("나만의-포케.png 를 저장했어요!");
    } catch (e) {
      console.error(e);
      hudNote("이미지를 만들지 못했어요. 다시 시도해 주세요");
    }
  }
  async function sharePoke() {
    // 클릭 즉시 링크를 열어야 팝업 차단에 걸리지 않음
    if (C.shareUrl) {
      const w = window.open(C.shareUrl, "_blank");
      if (w) w.opener = null;
      else location.href = C.shareUrl; // 새 창이 막히면 현재 창에서 이동
      return;
    }
    hudNote("자랑할 사진을 준비하는 중…");
    try {
      const c = await buildSaveCanvas();
      const blob = await toBlob(c);
      const file = new File([blob], C.saveImage.fileName, {
        type: "image/png",
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "나만의 포케",
          text: C.shareText,
        });
        return;
      }
      download(blob);
      try {
        await navigator.clipboard.writeText(location.href);
        hudNote("이미지를 저장하고 게임 링크를 복사했어요!");
      } catch (e) {
        hudNote("이미지를 저장했어요! SNS에 올려 자랑해 보세요");
      }
    } catch (e) {
      if (e && e.name === "AbortError") return;
      console.error(e);
      hudNote("공유하지 못했어요. 이미지 저장을 이용해 주세요");
    }
  }

  /* ---------- 명예의 포케 전당 ---------- */
  let honorList = null;
  async function findHonor() {
    if (honorList) return honorList;
    const h = C.honor,
      found = [];
    // 파일이 있는지만 묻기(HEAD) — 예전처럼 사진 전체를 내려받지 않음.
    // file:// 처럼 fetch 가 안 되는 환경에서는 이미지 로드로 확인
    const loadProbe = (url) =>
      new Promise((r) => {
        const i = new Image();
        i.onload = () => r(true);
        i.onerror = () => r(false);
        i.src = url;
      });
    const exists = async (path) => {
      const url = encodeURI(path);
      try {
        const res = await fetch(url, { method: "HEAD" });
        if (!res.ok) return false;
        const type = res.headers.get("content-type") || "";
        return !type || type.startsWith("image/"); // 없는 파일에 index.html 을 돌려주는 서버 대비
      } catch (e) {
        return loadProbe(url);
      }
    };
    // 번호 하나: 확장자들을 동시에 확인, probeExt 순서대로 우선
    const probeNum = async (n) => {
      const base = h.dir + String(n).padStart(2, "0") + ".";
      const hits = await Promise.all(h.probeExt.map((ext) => exists(base + ext)));
      const i = hits.indexOf(true);
      return i < 0 ? null : base + h.probeExt[i];
    };
    if (h.autoProbe) {
      // 여러 번호를 한 번에 확인(순서대로 기다리지 않음). 연속으로 probeMissStop 개 비면 멈춤
      const BATCH = 8;
      let miss = 0;
      for (let n = 1; n <= h.probeMax && miss < h.probeMissStop; n += BATCH) {
        const nums = [];
        for (let k = n; k < n + BATCH && k <= h.probeMax; k++) nums.push(k);
        const res = await Promise.all(nums.map(probeNum));
        for (const hit of res) {
          if (miss >= h.probeMissStop) break;
          if (hit) {
            found.push(hit);
            miss = 0;
          } else miss++;
        }
      }
    }
    const extra = (window.HONOR_POKE_IMAGES || [])
      .map((f) => h.dir + f)
      .filter((u) => !found.includes(u));
    const ok = await Promise.all(extra.map(exists));
    extra.forEach((u, i) => ok[i] && found.push(u));
    honorList = found.reverse();
    return honorList;
  }
  async function openHonor() {
    const board = $("#honorBoard");
    board.classList.add("open");
    board.setAttribute("aria-hidden", "false");
    $(".cork-title").src = isrc(C.images.btnHonor);
    gsap.fromTo(
      ".cork",
      { y: -H },
      { y: 0, duration: dur(0.6), ease: "power3.out" },
    );
    const grid = $("#honorGrid");
    grid.innerHTML = "";
    const list = await findHonor();
    $("#honorEmpty").style.display = list.length ? "none" : "block";
    list.forEach((u, i) => {
      const p = el("div", "polaroid", grid, {
        style: { transform: `rotate(${((i * 37) % 7) - 3}deg)` },
      });
      // 첫 화면(앞 8장)은 바로 받기 시작, 그 아래는 스크롤할 때. 받는 대로 회색 칸에 하나씩 나타남
      const im = el("img", "", p, {
        alt: `명예의 포케 ${list.length - i}`,
        loading: i < 8 ? "eager" : "lazy",
        decoding: "async",
      });
      im.src = encodeURI(u);
      el("span", "", p, { text: `No.${list.length - i}` });
    });
    gsap.from(grid.children, {
      y: -30,
      opacity: 0,
      stagger: 0.05,
      duration: dur(0.3),
    });
  }
  function closeHonor() {
    const board = $("#honorBoard");
    gsap.to(".cork", {
      y: -H,
      duration: dur(0.45),
      ease: "power2.in",
      onComplete: () => {
        board.classList.remove("open");
        board.setAttribute("aria-hidden", "true");
      },
    });
  }
  $("#honorClose").addEventListener("click", closeHonor);

  /* ---------- 다시하기 ---------- */
  async function restart() {
    if (state.busy) return;
    state.items.forEach((i) => i.el && i.el.remove());
    Object.assign(state, {
      items: [],
      order: [],
      hold: null,
      press: null,
      pending: null,
      cooking: null,
      sides: [],
    });
    ui.plate.style.display = "none";
    for (const id in sideUI.items) {
      sideUI.items[id].classList.remove("taken");
      sideUI.items[id].setAttribute("aria-pressed", "false");
    }
    for (const k in sideUI.tray.nodes) sideUI.tray.nodes[k].remove();
    sideUI.tray.nodes = {};
    setMemo(sideUI.memo, "사이드를 골라 트레이에 올려요", "없어도 괜찮아요");
    refreshReceipt();
    refreshBins();
    await moveCamera("build");
    intro();
  }

  /* ============================================================
   *  입력 처리 (Pointer Events)
   * ============================================================ */
  function onDown(e) {
    SFX.unlock();
    state.lastAct = performance.now();
    if (state.busy) return;
    const pt = toStage(e);
    if (state.scene === "build") return buildDown(e, pt);
    if (state.scene === "cook") return cookDown(e, pt);
  }
  function buildDown(e, pt) {
    const h = state.hold;
    if (h && h.mode === "click") {
      e.preventDefault();
      swallowClick();
      if (!finePointer || e.pointerType !== "mouse") {
        // 터치: 집게가 눌린 자리로 이동한 뒤 놓기
        state.busy = true;
        tongsGlide(pt.x, pt.y, 0.22).then(() => {
          state.busy = false;
          resolveHold(pt);
        });
      } else resolveHold(pt);
      return;
    }
    const bin = e.target.closest(".bin");
    const placed = e.target.closest(".placed");
    const plate = e.target.closest(".plate-pending");
    if (bin) {
      const id = bin.dataset.id,
        ing = ING[id];
      if (countOf(id) >= ing.maxCount) return maxedFeedback(id);
      if (ing.needsCook) {
        state.press = { id, start: pt };
        return;
      }
      startHold({ source: "bin", id, cook: null }, pt, e.pointerId);
    } else if (placed) {
      const it = state.items.find((i) => i.uid === +placed.dataset.uid);
      if (it)
        startHold(
          { source: "bowl", id: it.id, cook: it.cook, item: it },
          pt,
          e.pointerId,
        );
    } else if (plate && state.pending) {
      startHold(
        { source: "plate", id: state.pending.id, cook: state.pending.cook },
        pt,
        e.pointerId,
      );
    }
  }
  function cookDown(e, pt) {
    const ck = state.cooking;
    if (!ck || ck.frozen) return;
    if (e.target.closest(".wok-grab")) {
      e.preventDefault();
      ck.drag = { id: e.pointerId, p0: pt, O0: { x: ck.T.x, y: ck.T.y } };
      try {
        stage.setPointerCapture(e.pointerId);
      } catch (_) {}
      gsap.to(cookUI.handle, {
        filter: "brightness(1.15) drop-shadow(0 18px 14px rgba(0,0,0,.5))",
        duration: 0.15,
      });
    } else if (dist(pt, K.burner) < WOK.R) {
      $("#tWarn").textContent = "손잡이를 잡고 흔들어 주세요!";
      $("#tWarn").style.color = "var(--warn)";
      wiggle(cookUI.ticket);
    }
  }
  function onMove(e) {
    const pt = toStage(e);
    if (state.scene === "build") {
      if (state.hold && !state.busy) {
        const h = state.hold;
        if (h.mode === "drag" || e.pointerType === "mouse") tongsTo(pt.x, pt.y);
        if (h.mode === "drag") h.moved = Math.max(h.moved, dist(pt, h.start));
        lidPeek(inTrash(pt));
      } else if (e.pointerType === "mouse" && !state.busy) {
        tongsShow(true);
        tongsTo(pt.x, pt.y);
      }
    } else if (
      state.scene === "cook" &&
      state.cooking &&
      state.cooking.drag &&
      state.cooking.drag.id === e.pointerId
    ) {
      state.lastAct = performance.now();
      cookDragMove(pt);
    }
  }
  function onUp(e) {
    const pt = toStage(e);
    if (state.scene === "build") {
      if (state.press) {
        const p = state.press;
        state.press = null;
        if (dist(pt, p.start) < 20) goCook(p.id);
        return;
      }
      const h = state.hold;
      if (
        h &&
        h.mode === "drag" &&
        (h.pointerId == null || h.pointerId === e.pointerId)
      ) {
        if (h.moved > 14) resolveHold(pt);
        else {
          h.mode = "click";
          setMemo(
            ui.memo,
            "그릇에서 놓을 자리를 눌러요",
            "다른 곳을 누르면 제자리로 돌아가요",
          );
        }
      }
    } else if (state.scene === "cook" && state.cooking && state.cooking.drag) {
      state.cooking.drag = null;
      gsap.to(cookUI.handle, {
        filter: "drop-shadow(0 18px 14px rgba(0,0,0,.5))",
        duration: 0.2,
      });
    }
  }
  let swallow = false;
  function swallowClick() {
    swallow = true;
    setTimeout(() => (swallow = false), 400);
  }
  stage.addEventListener(
    "click",
    (e) => {
      if (swallow) {
        e.stopPropagation();
        e.preventDefault();
        swallow = false;
      }
    },
    true,
  );
  stage.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  stage.addEventListener("contextmenu", (e) => e.preventDefault());
  stage.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse" && !state.hold) tongsShow(false);
  });

  /* ---------- 소리 끄기 ---------- */
  const sw = $("#soundToggle");
  const syncSound = () => sw.setAttribute("aria-pressed", String(!SFX.muted));
  sw.addEventListener("click", () => {
    SFX.unlock();
    SFX.setMuted(!SFX.muted);
    syncSound();
    if (!SFX.muted) SFX.click();
  });
  syncSound();

  /* ---------- 일정 시간 조작이 없으면 다음 행동 안내 ---------- */
  setInterval(() => {
    if (state.busy || $("#honorBoard").classList.contains("open")) return;
    if (performance.now() - state.lastAct < C.idleHintSeconds * 1000) return;
    state.lastAct = performance.now() - (C.idleHintSeconds - 4) * 1000;
    let t = null;
    if (state.scene === "build") {
      if (state.hold) t = ui.bowl;
      else if (state.pending) t = ui.plate;
      else if (!state.items.length) {
        const ids = Object.keys(ui.bins);
        t = ui.bins[ids[Math.floor(Math.random() * ids.length)]];
      } else t = ui.complete;
    } else if (state.scene === "cook")
      t =
        cookUI.gauge.parentNode &&
        state.cooking &&
        state.cooking.progress >= RAW_MAX
          ? cookUI.done
          : cookUI.grab;
    else if (state.scene === "side")
      t = state.sides.length ? sideUI.next : sideUI.items[window.SIDES[0].id];
    else if (state.scene === "result") t = resUI.btns.save;
    if (t === cookUI.grab) {
      gsap.fromTo(
        cookUI.handle,
        { rotation: 0 },
        {
          keyframes: [
            { rotation: -mv(4) },
            { rotation: mv(4) },
            { rotation: 0 },
          ],
          duration: 0.5,
        },
      );
      if (state.cooking && !state.cooking.moved) {
        $("#tWarn").textContent = "손잡이를 잡고 좌우로 흔들어요";
        $("#tWarn").style.color = "#555";
      }
    } else wiggle(t, 1.2);
  }, 1000);

  /* ---------- 첫 화면 등장 ---------- */
  function intro() {
    // 등장 연출 중에도 조작 가능(입력을 막지 않음)
    state.busy = false;
    const bins = Object.values(ui.bins);
    const tl = gsap.timeline({
      onComplete: () => {
        if (!state.hold && !state.items.length) defaultMemo();
      },
    });
    defaultMemo();
    tl.from(ui.station, {
      x: -mv(120),
      opacity: 0,
      duration: dur(0.5),
      ease: "power3.out",
    })
      .from(
        bins,
        {
          y: -mv(40),
          opacity: 0,
          stagger: { each: RM ? 0 : 0.025 },
          duration: dur(0.35),
          ease: "back.out(2)",
        },
        "-=0.2",
      )
      .from(
        ui.bowl,
        {
          y: -mv(90),
          scale: 0.85,
          opacity: 0,
          duration: dur(0.55),
          ease: "back.out(1.4)",
          onComplete: () => SFX.drop(),
        },
        "-=0.35",
      )
      .from(
        ui.memo,
        {
          y: -mv(160),
          rotation: -8,
          duration: dur(0.5),
          ease: "back.out(1.6)",
        },
        "-=0.2",
      )
      .from(
        [ui.trash, ui.complete, ui.reset],
        {
          y: mv(120),
          opacity: 0,
          stagger: 0.08,
          duration: dur(0.45),
          ease: "power3.out",
        },
        "-=0.3",
      )
      .from(
        ui.receipt.parentNode.parentNode,
        { x: mv(200), opacity: 0, duration: dur(0.45), ease: "power3.out" },
        "-=0.4",
      );
  }

  /* ---------- 시작 ---------- */
  async function boot() {
    const loading = el("div", "memo", stage, {
      style: { left: "724px", top: "560px", width: "600px", zIndex: 99 },
    });
    loading.innerHTML = `<span class="m-main">주방 준비 중…</span><small class="m-sub">0%</small>`;
    await preloadAll((p) => {
      loading.querySelector(".m-sub").textContent = Math.round(p * 100) + "%";
    });
    loading.remove();
    buildKitchen();
    initTongs();
    buildCook();
    buildSide();
    buildResult();
    setBackdrop("build");
    refreshReceipt();
    refreshBins();
    if (MISSING.length) console.info("교체가 필요한 리소스:", MISSING);
    intro();
    // 디버그/테스트용 (콘솔에서 상태 확인)
    window.__poke = {
      state,
      layoutTray,
      MISSING,
      goCook,
      drawMeatChunk,
      addToBowl,
      buildSaveCanvas,
      toStage,
      S: () => S,
    };
  }
  boot();
})();
