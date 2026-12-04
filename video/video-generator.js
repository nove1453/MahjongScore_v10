/* ScoreLog Pro AI - annual video generator
 * Read-only: this module never reads or writes localStorage and never mutates app data.
 * Browser APIs: Canvas.captureStream + MediaRecorder. MP4 is preferred when supported.
 */
(function () {
  'use strict';

  const W = 1280;
  const H = 720;
  const FPS = 30;
  const MONTH_MS = 2000;
  const INTRO_MS = 1500;
  const OUTRO_MS = 3000;
  const COLORS = ['#38bdf8', '#fb923c', '#a78bfa', '#34d399'];
  const $ = (tag, attrs, parent) => {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      if (key === 'text') el.textContent = value;
      else if (key === 'style') Object.assign(el.style, value);
      else el.setAttribute(key, value);
    });
    if (parent) parent.appendChild(el);
    return el;
  };
  const num = value => Number.parseFloat(value) || 0;
  const money = value => `${value >= 0 ? '+' : '−'}${Math.abs(Math.round(value)).toLocaleString('ja-JP')}円`;
  const signed = value => `${value >= 0 ? '+' : '−'}${Math.abs(value).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}`;

  function aggregate(history, playerNames, year) {
    const months = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1, games: 0,
      players: playerNames.map(name => ({ name, score: 0, income: 0, cumScore: 0, cumIncome: 0 }))
    }));
    (Array.isArray(history) ? history : []).forEach(record => {
      if (!record || !record.date || !Array.isArray(record.players)) return;
      const date = new Date(record.date);
      if (!Number.isFinite(date.getTime()) || date.getFullYear() !== year) return;
      const selected = playerNames.map(name => record.players.find(p => p && p.name === name));
      // Compare only games in which every selected player participated.
      if (selected.some(p => !p)) return;
      const m = months[date.getMonth()];
      m.games += Math.max(0, ...selected.map(p => Array.isArray(p.scores) ? p.scores.length : 0));
      const rate = num(record.rate), chipRate = num(record.chipRate);
      selected.forEach((p, i) => {
        const score = (Array.isArray(p.scores) ? p.scores : []).reduce((sum, value) => sum + num(value), 0);
        const income = score * rate + num(p.chip) * chipRate;
        m.players[i].score += score;
        // Matches the Statistics report: income excludes table fees.
        m.players[i].income += income;
      });
    });
    const running = playerNames.map(() => ({ score: 0, income: 0 }));
    months.forEach(month => month.players.forEach((player, i) => {
      running[i].score += player.score;
      running[i].income += player.income;
      player.cumScore = running[i].score;
      player.cumIncome = running[i].income;
    }));
    return months;
  }

  function roundedRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function text(ctx, value, x, y, size, color, weight = 700, align = 'left') {
    ctx.font = `${weight} ${size}px -apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic",sans-serif`;
    ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillText(String(value), x, y);
  }
  function drawChart(ctx, cfg) {
    const { x, y, w, h, title, series, maxAbs, unit } = cfg;
    roundedRect(ctx, x, y, w, h, 22, '#ffffff', '#e2e8f0');
    text(ctx, title, x + 24, y + 30, 21, '#334155', 900);
    const left = x + 42, right = x + w - 18, top = y + 66, bottom = y + h - 52;
    const mid = (top + bottom) / 2;
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(left, mid); ctx.lineTo(right, mid); ctx.stroke();
    const range = Math.max(1, maxAbs);
    const scaleY = v => mid - (v / range) * (bottom - top) * 0.44;
    series.forEach((item, seriesIndex) => {
      const color = COLORS[seriesIndex % COLORS.length];
      ctx.beginPath();
      item.values.forEach((v, i) => {
        const px = left + (right - left) * (i / 11), py = scaleY(v);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      item.values.forEach((v, i) => {
        const px = left + (right - left) * (i / 11), py = scaleY(v);
        ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
      });
    });
    for (let i = 0; i < 12; i++) {
      const px = left + (right - left) * (i / 11);
      text(ctx, `${i + 1}月`, px, bottom + 17, 11, '#94a3b8', 700, 'center');
    }
    const legendCols = series.length > 2 ? 2 : series.length;
    const legendRows = Math.ceil(series.length / legendCols);
    series.forEach((item, i) => {
      const col = i % legendCols, row = Math.floor(i / legendCols);
      const lx = x + 20 + col * ((w - 40) / legendCols);
      const legendY = y + h - 13 - (legendRows - 1 - row) * 15;
      ctx.fillStyle = COLORS[i % COLORS.length]; ctx.fillRect(lx, legendY - 5, 9, 9);
      text(ctx, `${item.name} ${signed(item.values[item.values.length - 1])}${unit}`, lx + 14, legendY, 10, COLORS[i % COLORS.length], 900);
    });
  }

  function drawFrame(ctx, data, monthIndex, progress, playerNames, year, final = false) {
    const month = data[monthIndex] || data[11];
    ctx.clearRect(0, 0, W, H);
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0f172a'); grad.addColorStop(1, '#134e4a');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // Original sugoroku-inspired route. No copyrighted game assets are used.
    ctx.strokeStyle = 'rgba(167,243,208,.18)'; ctx.lineWidth = 5; ctx.setLineDash([14, 18]);
    ctx.beginPath(); ctx.moveTo(60, 160); ctx.bezierCurveTo(330, 20, 450, 280, 680, 150); ctx.bezierCurveTo(900, 30, 1000, 270, 1220, 120); ctx.stroke(); ctx.setLineDash([]);
    for (let i = 0; i < 12; i++) {
      const px = 70 + i * 103;
      ctx.beginPath(); ctx.arc(px, 150 + Math.sin(i * .9) * 48, 12, 0, Math.PI * 2);
      ctx.fillStyle = i <= monthIndex ? '#fbbf24' : '#475569'; ctx.fill();
    }
    text(ctx, 'SCORELOG  /  YEARLY JOURNEY', 64, 48, 15, '#a7f3d0', 800);
    text(ctx, `${year} 年間対戦ダイジェスト`, 64, 91, 34, '#ffffff', 900);
    text(ctx, final ? 'FINAL RESULT' : `${month.month}月  MONTHLY EVENT`, 64, 205, 23, '#fbbf24', 900);

    if (!final) {
      const alpha = Math.min(1, progress * 2.5);
      ctx.globalAlpha = alpha;
      roundedRect(ctx, 64, 245, 1152, 150, 22, 'rgba(255,255,255,.10)', 'rgba(255,255,255,.18)');
      text(ctx, `${month.month}月の対戦`, 88, 273, 18, '#cbd5e1', 700);
      text(ctx, `${month.games.toLocaleString('ja-JP')} 半荘`, 88, 315, 27, '#ffffff', 900);
      const cols = playerNames.length <= 2 ? 2 : 2;
      const cardW = (1080 - (cols - 1) * 14) / cols;
      month.players.forEach((player, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const x = 250 + col * (cardW + 14), y = 260 + row * 62;
        text(ctx, player.name, x, y, 17, COLORS[i % COLORS.length], 900);
        text(ctx, `${signed(player.score)}pt  /  ${money(player.income)}`, x + 115, y, 18, '#ffffff', 800);
      });
      ctx.globalAlpha = 1;
    }

    const visibleCount = final ? 12 : monthIndex + 1;
    const scoreSeries = playerNames.map((name, i) => ({ name, values: data.slice(0, visibleCount).map(m => m.players[i].cumScore) }));
    const incomeSeries = playerNames.map((name, i) => ({ name, values: data.slice(0, visibleCount).map(m => m.players[i].cumIncome) }));
    [scoreSeries, incomeSeries].forEach(series => series.forEach(item => {
      while (item.values.length < 12) item.values.push(item.values[item.values.length - 1] || 0);
    }));
    const scoreMax = Math.max(100, ...scoreSeries.flatMap(s => s.values.map(Math.abs))) * 1.15;
    const incomeMax = Math.max(1000, ...incomeSeries.flatMap(s => s.values.map(Math.abs))) * 1.15;
    drawChart(ctx, { x: 64, y: 420, w: 550, h: 250, title: '累計点数', series: scoreSeries, maxAbs: scoreMax, unit: 'pt' });
    drawChart(ctx, { x: 640, y: 420, w: 576, h: 250, title: '累計収支（場代除外）', series: incomeSeries, maxAbs: incomeMax, unit: '円' });
    if (final) {
      roundedRect(ctx, 250, 205, 780, 196, 22, 'rgba(15,23,42,.92)', 'rgba(255,255,255,.25)');
      text(ctx, '年間最終決算', 640, 232, 20, '#cbd5e1', 800, 'center');
      const sorted = month.players.slice().sort((a, b) => b.cumIncome - a.cumIncome);
      sorted.forEach((player, i) => {
        const y = 268 + i * 37;
        text(ctx, player.name, 300, y, 17, COLORS[playerNames.indexOf(player.name) % COLORS.length], 900);
        text(ctx, `収支 ${money(player.cumIncome)}  /  合計点数 ${signed(player.cumScore)}pt`, 510, y, 18, '#ffffff', 800);
      });
    }
  }

  function supportedMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    const candidates = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    return candidates.find(type => MediaRecorder.isTypeSupported(type)) || '';
  }

  function showOverlay() {
    const existing = document.getElementById('scorelog-video-overlay');
    if (existing) existing.remove();
    const root = $('div', { id: 'scorelog-video-overlay' }, document.body);
    Object.assign(root.style, { position: 'fixed', inset: '0', zIndex: '99999', background: 'rgba(15,23,42,.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', fontFamily: '-apple-system,BlinkMacSystemFont,sans-serif' });
    const panel = $('div', {}, root);
    Object.assign(panel.style, { width: 'min(100%,440px)', maxHeight: '90vh', overflow: 'auto', background: '#fff', borderRadius: '24px', padding: '22px', boxShadow: '0 24px 80px rgba(0,0,0,.3)' });
    return { root, panel };
  }

  async function recordVideo({ history, playerNames, year, status }) {
    if (!HTMLCanvasElement.prototype.captureStream || !window.MediaRecorder) {
      throw new Error('このブラウザは動画録画に対応していません。iOS Safariの最新版でお試しください。');
    }
    const data = aggregate(history, playerNames, year);
    const totalGames = data.reduce((s, m) => s + m.games, 0);
    if (!totalGames) throw new Error(`${year}年に選択した${playerNames.length}人全員が同卓した対局が見つかりません。`);
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvasを初期化できませんでした。');
    const stream = canvas.captureStream(FPS);
    const mimeType = supportedMime();
    if (!mimeType) throw new Error('このブラウザで利用可能な録画形式が見つかりません。');
    const chunks = [];
    let recorder;
    try { recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4500000 }); }
    catch (e) { stream.getTracks().forEach(t => t.stop()); throw new Error(`録画形式を初期化できませんでした（${mimeType}）。`); }
    const stopped = new Promise((resolve, reject) => {
      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onerror = e => reject(e.error || new Error('動画の録画中にエラーが発生しました。'));
      recorder.onstop = resolve;
    });
    const totalDuration = INTRO_MS + MONTH_MS * 12 + OUTRO_MS;
    const start = performance.now();
    recorder.start(250);
    status('動画を生成しています。画面を閉じず、そのままお待ちください。');
    await new Promise(resolve => {
      function frame(now) {
        const elapsed = Math.min(totalDuration, now - start);
        if (elapsed < INTRO_MS) {
          drawFrame(ctx, data, 0, elapsed / INTRO_MS, playerNames, year, false);
          roundedRect(ctx, 330, 290, 620, 120, 28, 'rgba(15,23,42,.84)', 'rgba(255,255,255,.3)');
          text(ctx, 'THE YEARLY MAHJONG JOURNEY', 640, 330, 24, '#a7f3d0', 900, 'center');
          text(ctx, `${year}  /  ${playerNames.join(' × ')}`, 640, 370, 26, '#ffffff', 900, 'center');
        } else if (elapsed < INTRO_MS + MONTH_MS * 12) {
          const local = elapsed - INTRO_MS;
          const index = Math.min(11, Math.floor(local / MONTH_MS));
          drawFrame(ctx, data, index, (local % MONTH_MS) / MONTH_MS, playerNames, year, false);
        } else {
          drawFrame(ctx, data, 11, 1, playerNames, year, true);
        }
        const pct = Math.min(100, Math.round(elapsed / totalDuration * 100));
        status(`動画を生成しています… ${pct}%`);
        if (elapsed >= totalDuration) resolve(); else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(t => t.stop());
    const actualType = recorder.mimeType || mimeType;
    const blob = new Blob(chunks, { type: actualType });
    if (!blob.size) throw new Error('動画データが空でした。もう一度お試しください。');
    return { blob, mimeType: actualType, data, totalGames };
  }

  async function open(options) {
    const history = Array.isArray(options && options.history) ? options.history : [];
    const names = Array.from(new Set(history.flatMap(h => (h && Array.isArray(h.players) ? h.players : []).map(p => p && p.name).filter(Boolean))));
    if (names.length < 2) { alert('動画生成には、対局履歴に2人以上のプレイヤーが必要です。'); return; }
    const { root, panel } = showOverlay();
    const close = () => root.remove();
    const currentYear = new Date().getFullYear();
    const years = Array.from(new Set(history.map(h => h && h.date ? new Date(h.date).getFullYear() : NaN).filter(Number.isFinite))).sort((a, b) => b - a);
    const title = $('h2', { text: '年間ダイジェスト動画' }, panel);
    Object.assign(title.style, { margin: '0 0 8px', fontSize: '22px', fontWeight: '900', color: '#0f172a' });
    const desc = $('p', { text: '2〜4人の対戦履歴から、月別イベントと累計グラフを動画にします。選択した全員が同卓した対局を集計します。' }, panel);
    Object.assign(desc.style, { margin: '0 0 18px', color: '#64748b', fontSize: '13px', lineHeight: '1.7' });
    const field = (label, element) => {
      const wrap = $('label', {}, panel);
      Object.assign(wrap.style, { display: 'block', margin: '12px 0', fontSize: '12px', fontWeight: '800', color: '#475569' });
      $('div', { text: label }, wrap);
      Object.assign(element.style, { width: '100%', marginTop: '7px', padding: '12px', border: '1px solid #cbd5e1', borderRadius: '12px', background: '#f8fafc', fontSize: '15px' });
      wrap.appendChild(element);
    };
    const makeSelect = () => $('select', {}, null);
    const yearSelect = makeSelect();
    years.forEach(y => { const op = $('option', { value: y, text: `${y}年` }, yearSelect); if (y === (years.includes(currentYear) ? currentYear : years[0])) op.selected = true; });
    const countSelect = makeSelect();
    [2, 3, 4].filter(n => n <= names.length).forEach(n => $('option', { value: n, text: `${n}人対戦` }, countSelect));
    const playerFields = $('div', {}, panel);
    const playerSelects = [];
    function renderPlayerSelects() {
      playerFields.innerHTML = '';
      playerSelects.length = 0;
      const count = Number(countSelect.value || 2);
      for (let i = 0; i < count; i++) {
        const select = makeSelect();
        names.forEach(name => $('option', { value: name, text: name }, select));
        if (names[i]) select.value = names[i];
        field(`プレイヤー${i + 1}`, select);
        playerFields.appendChild(select.parentElement);
        playerSelects.push(select);
      }
    }
    field('対象年', yearSelect);
    field('対戦人数', countSelect);
    panel.appendChild(playerFields);
    countSelect.addEventListener('change', renderPlayerSelects);
    renderPlayerSelects();
    const hint = $('p', { text: '動画尺：約28.5秒（オープニング＋12か月×2秒＋最終決算）。1280×720・30fpsで生成します。' }, panel);
    Object.assign(hint.style, { color: '#64748b', fontSize: '11px', lineHeight: '1.7', margin: '12px 0' });
    const status = $('p', { text: 'MP4対応時はMP4を優先します。対応していない場合はWebMで生成します。' }, panel);
    Object.assign(status.style, { color: '#0f766e', fontSize: '12px', fontWeight: '700', minHeight: '36px', lineHeight: '1.6' });
    const buttons = $('div', {}, panel); Object.assign(buttons.style, { display: 'flex', gap: '8px', marginTop: '16px' });
    const cancel = $('button', { type: 'button', text: '閉じる' }, buttons);
    Object.assign(cancel.style, { flex: '1', padding: '14px', borderRadius: '14px', background: '#f1f5f9', color: '#475569', fontWeight: '800' });
    cancel.onclick = close;
    const generate = $('button', { type: 'button', text: '動画を生成' }, buttons);
    Object.assign(generate.style, { flex: '2', padding: '14px', borderRadius: '14px', background: '#059669', color: '#fff', fontWeight: '900' });
    generate.onclick = async () => {
      const selectedNames = playerSelects.map(select => select.value);
      const year = Number(yearSelect.value);
      if (new Set(selectedNames).size !== selectedNames.length) { status.textContent = '同じプレイヤーを重複して選択できません。'; return; }
      generate.disabled = true; cancel.disabled = true; generate.textContent = '生成中…';
      try {
        const result = await recordVideo({ history, playerNames: selectedNames, year, status: message => { status.textContent = message; } });
        const ext = result.mimeType.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([result.blob], `ScoreLog_${year}_${selectedNames.join('_')}.${ext}`, { type: result.mimeType });
        const url = URL.createObjectURL(result.blob);
        status.textContent = `${ext.toUpperCase()}動画を生成しました。iPhoneでは「共有」から“ビデオを保存”を選ぶと写真アプリに保存できます。`;
        generate.textContent = '動画を保存・共有';
        generate.disabled = false; cancel.disabled = false;
        generate.onclick = async () => {
          if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
            try { await navigator.share({ files: [file], title: `ScoreLog ${year}年間対戦ダイジェスト` }); }
            catch (e) { if (e && e.name !== 'AbortError') status.textContent = '共有を開始できませんでした。下のリンクから保存してください。'; }
          } else {
            const a = document.createElement('a'); a.href = url; a.download = file.name; a.rel = 'noopener';
            document.body.appendChild(a); a.click(); a.remove();
            status.textContent = 'ダウンロードを開始しました。iPhoneでは共有メニューまたはファイルアプリから保存してください。';
          }
        };
        const preview = document.createElement('video');
        preview.controls = true; preview.playsInline = true; preview.src = url;
        Object.assign(preview.style, { display: 'block', width: '100%', marginTop: '14px', borderRadius: '12px', background: '#0f172a' });
        panel.appendChild(preview);
        const link = $('a', { href: url, download: file.name, text: '動画ファイルをダウンロード' }, panel);
        Object.assign(link.style, { display: 'block', marginTop: '12px', padding: '12px', borderRadius: '12px', background: '#ecfdf5', color: '#047857', textAlign: 'center', fontWeight: '800', fontSize: '13px' });
        const finalPlayers = result.data[11].players.map(p => `${p.name} ${money(p.cumIncome)}`).join(' ／ ');
        const summary = $('p', { text: `対象対戦：${result.totalGames}半荘 ／ 最終収支：${finalPlayers}` }, panel);
        Object.assign(summary.style, { marginTop: '10px', color: '#475569', fontSize: '12px', lineHeight: '1.7' });
      } catch (error) {
        status.textContent = error && error.message ? error.message : '動画生成に失敗しました。';
        generate.disabled = false; cancel.disabled = false; generate.textContent = 'もう一度生成';
      }
    };
  }

  window.ScoreLogVideo = { open, aggregate };
})();
