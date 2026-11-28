/*
 * 효과음 — 음원 파일 없이 Web Audio API로 합성합니다.
 * 첫 사용자 인터랙션 이후에만 AudioContext를 생성합니다.
 */
window.SFX = (function () {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let muted = false;
  let sizzle = null; // 지글지글 루프

  try { muted = localStorage.getItem("poke-muted") === "1"; } catch (e) {}

  function unlock() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  const ok = () => ctx && !muted;
  const now = () => ctx.currentTime;

  function env(g, t, a, peak, dcy) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
  }
  function tone(freq, t, dur, peak, type = "sine", dest = master) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    env(g, t, 0.004, peak, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }
  function noise(t, dur, peak, type, freq, q = 1, dest = master) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, 0.003, peak, dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
    return { s, f, g };
  }

  const api = {
    unlock,
    get muted() { return muted; },
    setMuted(m) {
      muted = m;
      try { localStorage.setItem("poke-muted", m ? "1" : "0"); } catch (e) {}
      if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02);
    },
    // 재료 집기: 집게 금속음
    pick() {
      if (!ok()) return;
      const t = now();
      [2350, 3480, 5120].forEach((f, i) => tone(f * (0.97 + Math.random() * 0.06), t + i * 0.004, 0.16 - i * 0.03, 0.09 / (i + 1), "sine"));
      noise(t, 0.03, 0.12, "highpass", 4000);
    },
    // 재료 담기: 가볍게 떨어지는 소리
    drop() {
      if (!ok()) return;
      const t = now();
      noise(t, 0.09, 0.35, "lowpass", 900, 0.8);
      const o = tone(180, t, 0.12, 0.18, "sine");
      o.frequency.exponentialRampToValueAtTime(80, t + 0.1);
      noise(t + 0.06, 0.05, 0.08, "bandpass", 2200, 2);
    },
    // 웍 움직이기: 금속 마찰음 (speed 0~1)
    scrape(speed) {
      if (!ok() || speed < 0.05) return;
      const t = now();
      const n = noise(t, 0.12, 0.05 + speed * 0.12, "bandpass", 1800 + speed * 2200, 6);
      n.f.frequency.linearRampToValueAtTime(1200 + speed * 1600, t + 0.12);
    },
    // 웍 흔들 때 고기 튀는 소리
    toss() {
      if (!ok()) return;
      const t = now();
      noise(t, 0.18, 0.22, "highpass", 2500);
      tone(420, t, 0.08, 0.05, "triangle");
    },
    // 고기 조리: 지글지글 루프 (intensity 0~1)
    sizzleStart() {
      if (!ctx || sizzle) return;
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf;
      s.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 3200;
      const g = ctx.createGain();
      g.gain.value = 0;
      // 기름 튀는 크래클: 진폭 변조
      const lfo = ctx.createOscillator();
      lfo.type = "square";
      lfo.frequency.value = 23;
      const lfoG = ctx.createGain();
      lfoG.gain.value = 0.35;
      const am = ctx.createGain();
      am.gain.value = 0.65;
      lfo.connect(lfoG).connect(am.gain);
      s.connect(hp).connect(am).connect(g).connect(master);
      s.start();
      lfo.start();
      sizzle = { s, g, lfo, hp };
    },
    sizzleLevel(v, burnt) {
      if (!sizzle) return;
      sizzle.g.gain.setTargetAtTime(muted ? 0 : 0.05 + v * 0.16, ctx.currentTime, 0.08);
      sizzle.lfo.frequency.setTargetAtTime(17 + Math.random() * 14, ctx.currentTime, 0.05);
      sizzle.hp.frequency.setTargetAtTime(burnt ? 2200 : 3200, ctx.currentTime, 0.3);
    },
    sizzleStop() {
      if (!sizzle) return;
      const z = sizzle;
      sizzle = null;
      z.g.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      setTimeout(() => { try { z.s.stop(); z.lfo.stop(); } catch (e) {} }, 600);
    },
    // 적절한 익힘 구간 진입
    ding() {
      if (!ok()) return;
      const t = now();
      tone(1318, t, 0.35, 0.12);
      tone(1976, t + 0.09, 0.45, 0.09);
    },
    warn() {
      if (!ok()) return;
      const t = now();
      tone(420, t, 0.15, 0.08, "square");
      tone(380, t + 0.18, 0.18, 0.08, "square");
    },
    // 조리 완료: 경쾌한 알림음
    cookDone() {
      if (!ok()) return;
      const t = now();
      [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.08, 0.3, 0.1, "triangle"));
    },
    // 쓰레기통 뚜껑
    lid() {
      if (!ok()) return;
      const t = now();
      noise(t, 0.06, 0.4, "bandpass", 1400, 1.5);
      [620, 1290, 2010].forEach((f) => tone(f, t, 0.35, 0.05, "sine"));
    },
    lidOpen() {
      if (!ok()) return;
      const t = now();
      tone(900, t, 0.12, 0.04, "sine");
      noise(t, 0.04, 0.1, "highpass", 3000);
    },
    // 감열지 영수증 출력
    receipt() {
      if (!ok()) return;
      const t = now();
      for (let i = 0; i < 9; i++) noise(t + i * 0.028, 0.018, 0.09, "bandpass", 3600 + Math.random() * 800, 4);
      const o = tone(2400, t, 0.26, 0.015, "sawtooth");
      o.frequency.linearRampToValueAtTime(2600, t + 0.25);
    },
    // 트레이 미끄러짐
    slide() {
      if (!ok()) return;
      const t = now();
      const n = noise(t, 0.7, 0.18, "lowpass", 500, 0.7);
      n.f.frequency.exponentialRampToValueAtTime(1600, t + 0.35);
      n.f.frequency.exponentialRampToValueAtTime(300, t + 0.7);
      tone(90, t + 0.62, 0.15, 0.12);
    },
    // 사이드 메뉴 올리기
    place() {
      if (!ok()) return;
      const t = now();
      tone(260, t, 0.1, 0.12, "triangle");
      noise(t, 0.05, 0.12, "lowpass", 1200);
    },
    // 최종 완성: 식당 카운터 종(서비스 벨) "띵—"
    complete() {
      if (!ok()) return;
      const strike = (t, vol) => {
        // 금속 타격음
        noise(t, 0.025, 0.25 * vol, "highpass", 5000);
        // 비조화 배음 — 종소리 특유의 금속성 울림
        const f0 = 2093;
        [[1, 0.16, 2.2], [2.76, 0.07, 1.4], [5.4, 0.035, 0.8], [8.93, 0.018, 0.45], [0.5, 0.03, 1.6]].forEach(([r, a, d]) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = "sine";
          o.frequency.setValueAtTime(f0 * r, t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(a * vol, t + 0.003);
          g.gain.exponentialRampToValueAtTime(0.0001, t + d);
          // 살짝 떨리는 맥놀이
          const lfo = ctx.createOscillator();
          const lg = ctx.createGain();
          lfo.frequency.value = 5 + r;
          lg.gain.value = f0 * r * 0.002;
          lfo.connect(lg).connect(o.frequency);
          o.connect(g).connect(master);
          o.start(t); lfo.start(t);
          o.stop(t + d + 0.05); lfo.stop(t + d + 0.05);
        });
      };
      const t = now();
      strike(t, 1);
      strike(t + 0.32, 0.8); // 띵-띵!
    },
    // 결과 화면 등장 멜로디
    fanfare() {
      if (!ok()) return;
      const t = now();
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.1, 0.45, 0.1, "triangle"));
      tone(1568, t + 0.42, 0.6, 0.06, "sine");
    },
    whoosh() {
      if (!ok()) return;
      const t = now();
      const n = noise(t, 0.45, 0.12, "bandpass", 400, 1.2);
      n.f.frequency.exponentialRampToValueAtTime(2400, t + 0.4);
    },
    click() {
      if (!ok()) return;
      tone(1600, now(), 0.05, 0.06, "square");
    },
  };
  return api;
})();
