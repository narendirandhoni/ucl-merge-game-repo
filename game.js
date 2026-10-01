/* Unify Merge — a drop-and-merge game for the Unified Consumption Layer.
 *
 * Cloud platform + data platform   -> Data Product (owned by one of four divisions)
 * Two Data Products, same division -> that division's core, which flies into the UCL layer
 * All four slots in the UCL layer  -> UCL absorbs the board and converts it into points
 */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Content
   * ------------------------------------------------------------------ */

  var CLOUDS = [
    { id: 'aws', label: 'AWS', color: '#FF9900', img: './tiles/aws.svg' },
    { id: 'azure', label: 'Azure', color: '#0078D4', img: './tiles/azure.svg' },
    { id: 'gcp', label: 'GCP', color: '#34A853', img: './tiles/gcp.svg' }
  ];

  var DATAS = [
    { id: 'snowflake', label: 'Snowflake', color: '#29B5E8', img: './tiles/snowflake.svg' },
    { id: 'databricks', label: 'Databricks', color: '#FF3621', img: './tiles/databricks.svg' }
  ];

  var DIVISIONS = [
    { id: 'pharma', name: 'Pharma', abbr: 'Pharma', short: 'PHARMA', lines: ['PHARMA'], color: '#5B8DEF' },
    { id: 'consumer', name: 'Consumer Health', abbr: 'Consumer', short: 'CONSUMER', lines: ['CONSUMER', 'HEALTH'], color: '#FF5CA8' },
    { id: 'crop', name: 'Crop Science', abbr: 'Crop Sci.', short: 'CROP', lines: ['CROP', 'SCIENCE'], color: '#6BBF4E' },
    { id: 'enabling', name: 'Enabling Functions', abbr: 'Enabling', short: 'ENABLING', lines: ['ENABLING', 'FUNCTIONS'], color: '#C08BFF' }
  ];

  // Radii authored against a 400px-wide board, scaled at runtime.
  var RADIUS = { cloud: 24, data: 34, product: 52, division: 70 };

  // What each tile left on the board is worth when UCL absorbs it.
  var TILE_VALUE = { cloud: 10, data: 20, product: 60 };

  var POINTS = { product: 25, core: 160, coreRepeat: 220, uclBase: 1000 };

  var REF_W = 400;
  var ASPECT_MIN = 1.1;
  var ASPECT_MAX = 1.8;
  var REF_DROP_Y = 46;
  var REF_DANGER_Y = 92;

  var GRAVITY = 2300;
  var RESTITUTION = 0.05;
  var FRICTION = 0.26;
  var VEL_ITER = 6;
  var POS_ITER = 7;
  var DT = 1 / 120;

  var DROP_COOLDOWN = 0.34;
  var OVERFLOW_LIMIT = 1.8;
  var COMBO_WINDOW = 0.8;
  var SPRINT_SECONDS = 90;
  var LEADERBOARD_SIZE = 25;

  var FORM_TIME = 0.4;   // core sits where it was built, so the player sees it
  var FLY_TIME = 0.8;    // then it travels into its UCL slot

  var HINT_LOUD = 4;     // seconds the rule reminder stays fully visible
  var HINT_FADE = 1.2;
  var HINT_IDLE = 0.16;  // opacity it settles at and keeps for the whole round

  /* ------------------------------------------------------------------ *
   * DOM
   * ------------------------------------------------------------------ */

  var $ = function (id) { return document.getElementById(id); };

  var appEl = $('app');
  var layoutEl = $('layout');
  var sidebarEl = $('sidebar');
  var hudEl = $('hud');
  var divrailEl = $('divrail');
  var totalsEl = $('totals');
  var minirankEl = $('minirank');
  var recipeEl = $('recipe');
  var trackbarEl = $('trackbar');
  var legendEl = $('legend');
  var stage = $('stage');
  var boardEl = $('board');

  var canvas = $('canvas');
  var ctx = canvas.getContext('2d');
  var nextCanvas = $('next-canvas');
  var nextCtx = nextCanvas.getContext('2d');

  var elScore = $('stat-score');
  var elBest = $('stat-best');
  var elUcl = $('stat-ucl');
  var elTimer = $('stat-timer');
  var elTimerWrap = $('stat-timer-wrap');
  var elPause = $('btn-pause');
  var elSlots = $('ucl-slots');
  var elBadge = $('ucl-badge');
  var elPlayerChip = $('player-chip');

  var overlays = {
    start: $('overlay-start'),
    help: $('overlay-help'),
    pause: $('overlay-pause'),
    board: $('overlay-board'),
    over: $('overlay-over')
  };

  /* ------------------------------------------------------------------ *
   * Assets
   * ------------------------------------------------------------------ */

  var images = {};
  CLOUDS.concat(DATAS).forEach(function (platform) {
    var img = new Image();
    img.decoding = 'async';
    img.src = platform.img;
    images[platform.id] = img;
  });

  var uclLogo = new Image();
  uclLogo.decoding = 'async';
  uclLogo.src = './ucl-logo.png';

  function ready(img) {
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  function platformById(id) {
    for (var i = 0; i < CLOUDS.length; i++) if (CLOUDS[i].id === id) return CLOUDS[i];
    for (var j = 0; j < DATAS.length; j++) if (DATAS[j].id === id) return DATAS[j];
    return CLOUDS[0];
  }

  /* ------------------------------------------------------------------ *
   * Sound
   * ------------------------------------------------------------------ */

  var audio = {
    ctx: null,
    enabled: true,
    unlock: function () {
      if (this.ctx) return;
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    },
    tone: function (freq, duration, type, volume, delay) {
      if (!this.enabled || !this.ctx) return;
      var now = this.ctx.currentTime + (delay || 0);
      var osc = this.ctx.createOscillator();
      var gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume || 0.12, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    },
    sweep: function (from, to, duration, volume, delay) {
      if (!this.enabled || !this.ctx) return;
      var now = this.ctx.currentTime + (delay || 0);
      var osc = this.ctx.createOscillator();
      var gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(from, now);
      osc.frequency.exponentialRampToValueAtTime(to, now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    },
    drop: function () { this.tone(150, 0.1, 'triangle', 0.07); },
    product: function (combo) { this.tone(420 + combo * 55, 0.18, 'sine', 0.1); },
    core: function () {
      [523, 784].forEach(function (f, i) { audio.tone(f, 0.26, 'sine', 0.11, i * 0.07); });
    },
    launch: function () { this.sweep(380, 1250, FLY_TIME * 0.9, 0.07); },
    lock: function () { this.tone(1320, 0.18, 'sine', 0.1); },
    ucl: function () {
      [523, 659, 784, 1047, 1319].forEach(function (f, i) {
        audio.tone(f, 0.55, 'sine', 0.12, i * 0.08);
      });
    },
    over: function () {
      [392, 330, 262].forEach(function (f, i) { audio.tone(f, 0.33, 'triangle', 0.1, i * 0.11); });
    }
  };

  /* ------------------------------------------------------------------ *
   * World state
   * ------------------------------------------------------------------ */

  var W = 0;
  var H = 0;
  var S = 1;
  var dropY = 0;
  var dangerY = 0;

  var bodies = [];
  var particles = [];
  var floaters = [];
  var flights = [];
  var clearing = null;
  var uclEvent = null;

  var state = 'menu';
  var mode = 'sprint';

  var score = 0;
  var timeLeft = SPRINT_SECONDS;
  var dropTimer = 0;
  var overflowTimer = 0;
  var comboCount = 0;
  var comboTimer = 0;
  var shake = 0;
  var flash = 0;
  var hintAge = 0;

  var stats = { platforms: 0, products: 0, cores: 0, ucl: 0 };
  var divisionCounts = [0, 0, 0, 0];
  var collected = [false, false, false, false];
  var railDirty = true;

  var currentSpec = null;
  var nextSpec = null;
  var aimX = 0;
  var pointerActive = false;

  var STATIC = { x: 0, y: 0, vx: 0, vy: 0, omega: 0, im: 0, iI: 0 };

  var desktopQuery = window.matchMedia('(min-width: 920px)');

  /* ------------------------------------------------------------------ *
   * Persistence — leaderboard and division standings
   * ------------------------------------------------------------------ */

  var STORE_KEY = 'unifymerge.v2';

  var store = {
    sprint: [],
    endless: [],
    divisionTotals: [0, 0, 0, 0],
    lastName: '',
    lastDivision: 0
  };

  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed.sprint)) store.sprint = parsed.sprint;
      if (Array.isArray(parsed.endless)) store.endless = parsed.endless;
      if (Array.isArray(parsed.divisionTotals) && parsed.divisionTotals.length === 4) {
        store.divisionTotals = parsed.divisionTotals;
      }
      store.lastName = parsed.lastName || '';
      store.lastDivision = parsed.lastDivision || 0;
    } catch (err) { /* corrupt or unavailable storage: start fresh */ }
  }

  function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (err) { /* private mode */ }
  }

  /* ------------------------------------------------------------------ *
   * Shared leaderboard
   *
   * When the site is deployed with the companion Netlify function, every
   * phone and the booth laptop read and write the same board. Without it the
   * game still works, scoring against whatever this browser has stored.
   * ------------------------------------------------------------------ */

  var REMOTE_URL = '/api/scores';
  var remote = { available: false, checked: false, busy: false };

  function adoptBoard(board) {
    if (!board || typeof board !== 'object') return false;
    if (!Array.isArray(board.sprint) || !Array.isArray(board.endless)) return false;
    store.sprint = board.sprint;
    store.endless = board.endless;
    if (Array.isArray(board.divisionTotals) && board.divisionTotals.length === 4) {
      store.divisionTotals = board.divisionTotals;
    }
    saveStore();
    return true;
  }

  function remoteRequest(options) {
    if (!window.fetch || location.protocol === 'file:') return Promise.resolve(null);
    return fetch(REMOTE_URL, options)
      .then(function (response) {
        if (!response.ok) throw new Error('status ' + response.status);
        var type = response.headers.get('content-type') || '';
        if (type.indexOf('json') === -1) throw new Error('not json');
        return response.json();
      })
      .catch(function () { return null; });
  }

  function refreshRemote() {
    return remoteRequest({ method: 'GET', headers: { accept: 'application/json' } })
      .then(function (board) {
        remote.checked = true;
        remote.available = adoptBoard(board);
        if (remote.available) {
          updateHud();
          renderMiniRank();
        }
        updateBoardStatus();
        return remote.available;
      });
  }

  function pushScoreRemote(value, uclCount, counts) {
    return remoteRequest({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mode: mode,
        name: store.lastName,
        division: store.lastDivision,
        score: value,
        ucl: uclCount,
        divisionCounts: counts
      })
    }).then(function (board) {
      remote.checked = true;
      remote.available = adoptBoard(board);
      updateBoardStatus();
      return remote.available;
    });
  }

  function updateBoardStatus() {
    var text = remote.available
      ? 'Shared board — everyone at the stand'
      : (remote.checked ? 'This device only — shared board unavailable' : 'Checking shared board…');
    var status = $('board-status');
    status.textContent = text;
    status.classList.toggle('is-shared', remote.available);
  }

  function bestScore() {
    var list = store[mode];
    return list.length ? list[0].score : 0;
  }

  function submitScore(value, uclCount) {
    var list = store[mode];
    var entry = {
      name: store.lastName,
      division: store.lastDivision,
      score: value,
      ucl: uclCount,
      at: Date.now()
    };
    list.push(entry);
    list.sort(function (a, b) { return b.score - a.score; });
    store[mode] = list.slice(0, LEADERBOARD_SIZE);
    saveStore();
    return store[mode].indexOf(entry) + 1 || 0;
  }

  /* ------------------------------------------------------------------ *
   * Bodies
   * ------------------------------------------------------------------ */

  function radiusFor(kind) { return RADIUS[kind] * S; }

  function makeBody(spec, x, y) {
    var r = radiusFor(spec.kind);
    var m = r * r * 0.001;
    return {
      kind: spec.kind,
      platformId: spec.platformId || null,
      div: spec.div === undefined ? -1 : spec.div,
      x: x,
      y: y,
      vx: 0,
      vy: 0,
      angle: (Math.random() - 0.5) * 0.5,
      omega: 0,
      r: r,
      m: m,
      im: 1 / m,
      iI: 1 / (0.5 * m * r * r),
      age: 0,
      spawn: 0,
      dead: false
    };
  }

  function rescaleBody(b) {
    b.r = radiusFor(b.kind);
    b.m = b.r * b.r * 0.001;
    b.im = 1 / b.m;
    b.iI = 1 / (0.5 * b.m * b.r * b.r);
  }

  function tileColor(spec) {
    return spec.kind === 'product' || spec.kind === 'division'
      ? DIVISIONS[spec.div].color
      : platformById(spec.platformId).color;
  }

  /* ------------------------------------------------------------------ *
   * Physics — sequential impulses over circles only
   * ------------------------------------------------------------------ */

  function solveContact(a, b, nx, ny, ra, rb) {
    // Contact-point velocities include the spin term, which is what makes tiles roll.
    var avx = a.vx - a.omega * ra * ny;
    var avy = a.vy + a.omega * ra * nx;
    var bvx = b.vx + b.omega * rb * ny;
    var bvy = b.vy - b.omega * rb * nx;

    var vn = (bvx - avx) * nx + (bvy - avy) * ny;
    if (vn > 0) return;

    var invSum = a.im + b.im;
    if (invSum <= 0) return;

    // Restitution only on genuine impacts; resting stacks would jitter otherwise.
    var e = vn < -2.5 * S ? RESTITUTION : 0;
    var jn = -(1 + e) * vn / invSum;

    a.vx -= jn * nx * a.im;
    a.vy -= jn * ny * a.im;
    b.vx += jn * nx * b.im;
    b.vy += jn * ny * b.im;

    var tx = -ny;
    var ty = nx;
    avx = a.vx - a.omega * ra * ny;
    avy = a.vy + a.omega * ra * nx;
    bvx = b.vx + b.omega * rb * ny;
    bvy = b.vy - b.omega * rb * nx;
    var vt = (bvx - avx) * tx + (bvy - avy) * ty;

    var denom = invSum + a.iI * ra * ra + b.iI * rb * rb;
    if (denom <= 0) return;
    var jt = -vt / denom;
    var max = FRICTION * jn;
    if (jt > max) jt = max;
    if (jt < -max) jt = -max;

    a.vx -= jt * tx * a.im;
    a.vy -= jt * ty * a.im;
    a.omega -= a.iI * ra * jt;
    b.vx += jt * tx * b.im;
    b.vy += jt * ty * b.im;
    b.omega -= b.iI * rb * jt;
  }

  function solveWallVelocity(b) {
    if (b.x - b.r < 0) solveContact(b, STATIC, -1, 0, b.r, 0);
    if (b.x + b.r > W) solveContact(b, STATIC, 1, 0, b.r, 0);
    if (b.y + b.r > H) solveContact(b, STATIC, 0, 1, b.r, 0);
  }

  function clampToBoard(b) {
    if (b.x - b.r < 0) b.x = b.r;
    if (b.x + b.r > W) b.x = W - b.r;
    if (b.y + b.r > H) b.y = H - b.r;
  }

  function solvePositions() {
    var slop = 0.08 * S;
    for (var i = 0; i < bodies.length; i++) {
      var a = bodies[i];
      for (var j = i + 1; j < bodies.length; j++) {
        var b = bodies[j];
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var min = a.r + b.r;
        var sq = dx * dx + dy * dy;
        if (sq >= min * min || sq === 0) continue;
        var d = Math.sqrt(sq);
        var nx = dx / d;
        var ny = dy / d;
        var pen = min - d - slop;
        if (pen <= 0) continue;
        var corr = (pen * 0.85) / (a.im + b.im);
        a.x -= nx * corr * a.im;
        a.y -= ny * corr * a.im;
        b.x += nx * corr * b.im;
        b.y += ny * corr * b.im;
      }
      clampToBoard(a);
    }
  }

  function stepPhysics(dt) {
    var g = GRAVITY * S;
    var i, j;

    for (i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      b.vy += g * dt;
      b.vx *= 0.9994;
      b.vy *= 0.9994;
      b.omega *= 0.985;
      b.age += dt;
    }

    for (var it = 0; it < VEL_ITER; it++) {
      for (i = 0; i < bodies.length; i++) {
        var a = bodies[i];
        for (j = i + 1; j < bodies.length; j++) {
          var o = bodies[j];
          var dx = o.x - a.x;
          var dy = o.y - a.y;
          var min = a.r + o.r;
          var sq = dx * dx + dy * dy;
          if (sq >= min * min || sq === 0) continue;
          var d = Math.sqrt(sq);
          solveContact(a, o, dx / d, dy / d, a.r, o.r);
        }
        solveWallVelocity(a);
      }
    }

    for (i = 0; i < bodies.length; i++) {
      var p = bodies[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.omega * dt;
      p.spawn = Math.min(1, p.spawn + dt * 7);
    }

    for (var pi = 0; pi < POS_ITER; pi++) solvePositions();

    // Pair corrections run after each body's own clamp, so settle the walls last.
    for (i = 0; i < bodies.length; i++) clampToBoard(bodies[i]);
  }

  /* ------------------------------------------------------------------ *
   * Merge rules
   * ------------------------------------------------------------------ */

  function mergeResult(a, b) {
    if ((a.kind === 'cloud' && b.kind === 'data') || (a.kind === 'data' && b.kind === 'cloud')) {
      return 'product';
    }
    if (a.kind === 'product' && b.kind === 'product' && a.div === b.div) return 'core';
    return null;
  }

  function resolveMerges() {
    var tolerance = 1.5 * S;
    var changed = false;

    for (var i = 0; i < bodies.length; i++) {
      var a = bodies[i];
      if (a.dead) continue;
      for (var j = i + 1; j < bodies.length; j++) {
        var b = bodies[j];
        if (b.dead) continue;
        var kind = mergeResult(a, b);
        if (!kind) continue;
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var reach = a.r + b.r + tolerance;
        if (dx * dx + dy * dy > reach * reach) continue;
        applyMerge(a, b, kind);
        changed = true;
        break;
      }
    }

    if (changed) bodies = bodies.filter(function (body) { return !body.dead; });
  }

  function applyMerge(a, b, kind) {
    a.dead = true;
    b.dead = true;

    var mx = (a.x + b.x) / 2;
    var my = (a.y + b.y) / 2;

    comboCount = comboTimer > 0 ? Math.min(comboCount + 1, 5) : 1;
    comboTimer = COMBO_WINDOW;

    if (kind === 'product') {
      var div = pickDivision();
      var body = makeBody({ kind: 'product', div: div }, mx, my);
      body.vx = (a.vx + b.vx) * 0.25;
      body.vy = (a.vy + b.vy) * 0.25 - 40 * S;
      bodies.push(body);

      stats.products += 1;
      divisionCounts[div] += 1;
      store.divisionTotals[div] += 1;
      railDirty = true;
      burst(mx, my, DIVISIONS[div].color, 18, RADIUS.product * S);
      addScore(POINTS.product * comboCount, mx, my,
        DIVISIONS[div].short + ' PRODUCT +' + POINTS.product * comboCount, DIVISIONS[div].color, 15);
      audio.product(comboCount);
      return;
    }

    // Cores never join the pile: they form in place, then fly into the UCL layer.
    stats.cores += 1;
    burst(mx, my, DIVISIONS[a.div].color, 30, RADIUS.division * S);
    shake = Math.max(shake, 10);
    var points = collected[a.div] ? POINTS.coreRepeat : POINTS.core * comboCount;
    addScore(points, mx, my - 30 * S,
      DIVISIONS[a.div].short + ' CORE +' + points, DIVISIONS[a.div].color, 18);
    audio.core();
    launchCore(a.div, mx, my);
  }

  // Division choice nudges the round along: finish a waiting pair, and steer
  // towards slots the UCL layer is still missing.
  function pickDivision() {
    var pending = [0, 0, 0, 0];
    bodies.forEach(function (b) {
      if (!b.dead && b.kind === 'product') pending[b.div] += 1;
    });
    flights.forEach(function (f) { if (!f.landed) pending[f.div] += 0; });

    var weights = [];
    var total = 0;
    for (var i = 0; i < 4; i++) {
      var w = 1;
      if (pending[i] % 2 === 1) w *= 2.2;
      if (collected[i]) w *= 0.3;
      weights.push(w);
      total += w;
    }

    var roll = Math.random() * total;
    for (var j = 0; j < 4; j++) {
      roll -= weights[j];
      if (roll <= 0) return j;
    }
    return 3;
  }

  /* ------------------------------------------------------------------ *
   * Cores flying into the UCL layer
   * ------------------------------------------------------------------ */

  // Where the division's slot sits, in canvas coordinates. The slot usually lives
  // outside the canvas, which is the point: the core visibly leaves the board.
  function slotTarget(div) {
    var chip = railChips[div] && railChips[div].chip;
    var canvasRect = canvas.getBoundingClientRect();
    if (!chip) return { x: W / 2, y: -60 * S };
    var chipRect = chip.getBoundingClientRect();
    return {
      x: chipRect.left + chipRect.width / 2 - canvasRect.left,
      y: chipRect.top + chipRect.height / 2 - canvasRect.top
    };
  }

  function launchCore(div, x, y) {
    flights.push({
      div: div,
      x0: x,
      y0: y,
      x: x,
      y: y,
      r: radiusFor('division'),
      t: 0,
      landed: false,
      launched: false
    });
  }

  function updateFlights(dt) {
    for (var i = flights.length - 1; i >= 0; i--) {
      var f = flights[i];
      f.t += dt;

      if (f.t < FORM_TIME) continue;

      if (!f.launched) {
        f.launched = true;
        // Resolve the target late, so a resize mid-round still aims correctly.
        var target = slotTarget(f.div);
        f.x1 = target.x;
        f.y1 = target.y;
        audio.launch();
      }

      var k = Math.min(1, (f.t - FORM_TIME) / FLY_TIME);
      var ease = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      f.x = f.x0 + (f.x1 - f.x0) * ease;
      f.y = f.y0 + (f.y1 - f.y0) * ease - Math.sin(ease * Math.PI) * 40 * S;

      if (Math.random() < 0.8) {
        particles.push({
          x: f.x + (Math.random() - 0.5) * f.r * 0.5,
          y: f.y + (Math.random() - 0.5) * f.r * 0.5,
          vx: (Math.random() - 0.5) * 30 * S,
          vy: (Math.random() - 0.5) * 30 * S,
          r: (1.4 + Math.random() * 2.2) * S,
          life: 0.35,
          max: 0.35,
          color: DIVISIONS[f.div].color
        });
      }

      if (k >= 1) {
        landCore(f.div);
        flights.splice(i, 1);
      }
    }
  }

  function landCore(div) {
    audio.lock();
    popChip(div);
    if (!collected[div]) {
      collected[div] = true;
      railDirty = true;
      updateRail();
      if (collected.every(Boolean)) completeUcl();
    }
  }

  function popChip(div) {
    var chip = railChips[div] && railChips[div].chip;
    if (!chip) return;
    chip.classList.add('is-landing');
    setTimeout(function () { chip.classList.remove('is-landing'); }, 320);
  }

  /* ------------------------------------------------------------------ *
   * UCL absorbs the board
   * ------------------------------------------------------------------ */

  function completeUcl() {
    var absorbed = 0;
    var tiles = bodies.map(function (b) {
      absorbed += TILE_VALUE[b.kind] || 0;
      return {
        kind: b.kind,
        platformId: b.platformId,
        div: b.div,
        x: b.x,
        y: b.y,
        r: b.r,
        angle: b.angle,
        d: Math.hypot(b.x - W / 2, b.y - H * 0.7)
      };
    });

    tiles.sort(function (p, q) { return p.d - q.d; });
    tiles.forEach(function (tile, index) { tile.popAt = index * 0.035; });

    var total = POINTS.uclBase + absorbed;
    score += total;
    stats.ucl += 1;

    bodies = [];
    clearing = { tiles: tiles, t: 0, index: 0, span: tiles.length * 0.035 + 0.5 };
    uclEvent = { t: 0, cx: W / 2, cy: H * 0.42, count: tiles.length, total: total };

    collected = [false, false, false, false];
    railDirty = true;
    updateRail();

    shake = Math.max(shake, 24);
    flash = 1;
    audio.ucl();
    updateHud();

    elBadge.classList.add('is-full');
    setTimeout(function () { elBadge.classList.remove('is-full'); }, 1600);
  }

  function addScore(points, x, y, text, color, size) {
    score += points;
    pushFloater(x, y, text, color, size * S, 1.05);
    updateHud();
  }

  function pushFloater(x, y, text, color, size, life) {
    // Stagger labels that land on top of each other during a combo.
    var offset = 0;
    floaters.forEach(function (other) {
      if (Math.abs(other.x - x) < 110 * S && Math.abs(other.y - (y + offset)) < 26 * S) {
        offset -= 26 * S;
      }
    });
    floaters.push({ x: x, y: y + offset, life: life, text: text, color: color, size: size });
  }

  /* ------------------------------------------------------------------ *
   * Effects
   * ------------------------------------------------------------------ */

  function burst(x, y, color, count, radius) {
    for (var i = 0; i < count; i++) {
      var angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      var speed = (90 + Math.random() * 190) * S;
      particles.push({
        x: x + Math.cos(angle) * radius * 0.6,
        y: y + Math.sin(angle) * radius * 0.6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: (1.6 + Math.random() * 3) * S,
        life: 0.5 + Math.random() * 0.35,
        max: 0.85,
        color: color
      });
    }
  }

  function updateEffects(dt) {
    var i;
    for (i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 900 * S * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
    }
    for (i = floaters.length - 1; i >= 0; i--) {
      var f = floaters[i];
      f.life -= dt;
      if (f.life <= 0) { floaters.splice(i, 1); continue; }
      f.y -= 46 * S * dt;
    }
    if (shake > 0) shake = Math.max(0, shake - dt * 60);
    if (flash > 0) flash = Math.max(0, flash - dt * 1.6);
    if (state === 'playing') hintAge += dt;
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) comboCount = 0;
    }

    if (clearing) {
      clearing.t += dt;
      while (clearing.index < clearing.tiles.length &&
             clearing.tiles[clearing.index].popAt <= clearing.t) {
        var tile = clearing.tiles[clearing.index];
        burst(tile.x, tile.y, tileColor(tile), 10, tile.r);
        audio.tone(600 + clearing.index * 24, 0.08, 'sine', 0.05);
        clearing.index += 1;
      }
      if (clearing.t > clearing.span) clearing = null;
    }

    if (uclEvent) {
      uclEvent.t += dt;
      if (uclEvent.t > 0.25 && !uclEvent.popped) {
        uclEvent.popped = true;
        pushFloater(uclEvent.cx, uclEvent.cy - 70 * S, 'UCL +' + uclEvent.total, '#6BBF4E', 26 * S, 2);
        if (uclEvent.count) {
          pushFloater(uclEvent.cx, uclEvent.cy - 40 * S,
            uclEvent.count + ' TILES ABSORBED', '#23C4D8', 13 * S, 2);
        }
      }
      if (uclEvent.t > 2.1) uclEvent = null;
    }
  }

  /* ------------------------------------------------------------------ *
   * Drawing
   * ------------------------------------------------------------------ */

  function rgba(hex, alpha) {
    var n = parseInt(hex.replace('#', ''), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function paintTile(c, spec, cx, cy, r, angle, alpha) {
    var color = tileColor(spec);

    c.save();
    c.globalAlpha = alpha === undefined ? 1 : alpha;
    c.translate(cx, cy);

    var grad = c.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r);
    grad.addColorStop(0, rgba(color, spec.kind === 'division' ? 0.5 : 0.42));
    grad.addColorStop(0.55, rgba(color, 0.16));
    grad.addColorStop(1, '#10151c');
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = grad;
    c.fill();

    c.save();
    c.clip();
    c.rotate(angle || 0);
    if (spec.kind === 'product') paintProductGlyph(c, r, color, DIVISIONS[spec.div], angle || 0);
    else if (spec.kind === 'division') paintDivisionGlyph(c, r, color, DIVISIONS[spec.div], angle || 0);
    else {
      var img = ready(images[spec.platformId]);
      if (img) c.drawImage(img, -r * 0.58, -r * 0.58, r * 1.16, r * 1.16);
    }
    c.restore();

    c.lineWidth = Math.max(1, r * 0.075);
    c.strokeStyle = rgba(color, 0.85);
    c.beginPath();
    c.arc(0, 0, r - c.lineWidth / 2, 0, Math.PI * 2);
    c.stroke();

    // A single top-left highlight reads as glass without costing a second pass.
    c.beginPath();
    c.ellipse(-r * 0.32, -r * 0.42, r * 0.3, r * 0.17, -0.7, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.14)';
    c.fill();

    c.restore();
  }

  function paintProductGlyph(c, r, color, division, angle) {
    var box = r * 0.46;
    c.save();
    c.translate(0, -r * 0.2);
    c.lineWidth = Math.max(1.4, r * 0.07);
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    roundRect(c, -box / 2, -box / 2, box, box, box * 0.24);
    c.stroke();
    c.beginPath();
    c.moveTo(-box * 0.2, 0);
    c.lineTo(-box * 0.04, box * 0.17);
    c.lineTo(box * 0.22, -box * 0.16);
    c.stroke();
    c.restore();

    // Labels stay upright no matter how the tile tumbles.
    c.save();
    c.rotate(-angle);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = '800 ' + r * 0.2 + 'px Inter, system-ui, sans-serif';
    c.fillText(division.short, 0, r * 0.26);
    c.fillStyle = rgba(color, 0.95);
    c.font = '700 ' + r * 0.14 + 'px Inter, system-ui, sans-serif';
    c.fillText('DATA PRODUCT', 0, r * 0.52);
    c.restore();
  }

  function paintDivisionGlyph(c, r, color, division, angle) {
    // A hex ring reads as "core" and separates divisions from products at a glance.
    c.save();
    c.translate(0, -r * 0.26);
    c.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = (Math.PI / 3) * i - Math.PI / 2;
      var px = Math.cos(a) * r * 0.3;
      var py = Math.sin(a) * r * 0.3;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
    c.lineWidth = Math.max(1.6, r * 0.055);
    c.strokeStyle = color;
    c.stroke();
    c.fillStyle = rgba(color, 0.3);
    c.fill();
    c.restore();

    c.save();
    c.rotate(-angle);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = '800 ' + r * 0.16 + 'px Inter, system-ui, sans-serif';
    var lines = division.lines;
    for (var j = 0; j < lines.length; j++) c.fillText(lines[j], 0, r * 0.14 + j * r * 0.2);
    c.fillStyle = rgba(color, 0.95);
    c.font = '700 ' + r * 0.12 + 'px Inter, system-ui, sans-serif';
    c.fillText('DIVISION CORE', 0, r * (0.14 + lines.length * 0.2 + 0.06));
    c.restore();
  }

  var uclMark;

  // The wordmark ships on an opaque black plate. Key it out once by turning
  // brightness into alpha, so the "U" can sit on the board with no box around it.
  function buildUclMark() {
    if (uclMark !== undefined) return uclMark;
    var img = ready(uclLogo);
    if (!img) return null;

    var h = img.naturalHeight;
    var w = Math.min(img.naturalWidth, Math.round(h * 1.05));
    var off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    var oc = off.getContext('2d');
    oc.drawImage(img, 0, 0, w, h, 0, 0, w, h);

    try {
      var frame = oc.getImageData(0, 0, w, h);
      var px = frame.data;
      for (var i = 0; i < px.length; i += 4) {
        px[i + 3] = Math.max(px[i], px[i + 1], px[i + 2]);
      }
      oc.putImageData(frame, 0, 0);
    } catch (err) {
      // Reading pixels fails on file:// URLs; the additive fallback covers that.
      uclMark = null;
      return null;
    }

    uclMark = off;
    return uclMark;
  }

  function paintUclMark(c, size) {
    var mark = buildUclMark();
    if (mark) {
      c.drawImage(mark, -size / 2, -size / 2, size, size);
      return;
    }
    var img = ready(uclLogo);
    if (img) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.drawImage(img, 0, 0, Math.min(img.naturalWidth, img.naturalHeight * 1.05),
        img.naturalHeight, -size / 2, -size / 2, size, size);
      c.restore();
      return;
    }
    c.fillStyle = '#6BBF4E';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '800 ' + size * 0.4 + 'px Inter, system-ui, sans-serif';
    c.fillText('UCL', 0, 0);
  }

  function render() {
    var sx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    var sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(sx, sy);

    drawGrid();
    drawDangerLine();
    if (state !== 'menu') drawHint();

    var i;
    for (i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      var pop = 0.78 + 0.22 * Math.min(1, b.spawn);
      paintTile(ctx, b, b.x, b.y, b.r * pop, b.angle);
    }

    // Tiles waiting their turn in the absorb sequence.
    if (clearing) {
      for (i = clearing.index; i < clearing.tiles.length; i++) {
        var t = clearing.tiles[i];
        paintTile(ctx, t, t.x, t.y, t.r, t.angle);
      }
    }

    if (uclEvent) drawUclEvent();
    drawFlights();

    if (state === 'playing' && dropTimer <= 0 && currentSpec) drawAimer();

    for (i = 0; i < particles.length; i++) {
      var p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (i = 0; i < floaters.length; i++) {
      var f = floaters[i];
      ctx.globalAlpha = Math.min(1, f.life / 0.4);
      ctx.font = '800 ' + f.size + 'px Inter, system-ui, sans-serif';
      // Keep the whole label inside the board, however close to the wall it popped.
      var half = ctx.measureText(f.text).width / 2 + 4 * S;
      var fx = clamp(f.x, Math.min(half, W / 2), Math.max(W - half, W / 2));
      ctx.lineWidth = f.size * 0.22;
      ctx.strokeStyle = 'rgba(8,11,15,0.82)';
      ctx.strokeText(f.text, fx, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, fx, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (flash > 0) {
      ctx.fillStyle = 'rgba(107,191,78,' + flash * 0.3 + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawGrid() {
    var gap = 26 * S;
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (var x = gap / 2; x < W; x += gap) {
      for (var y = gap / 2; y < H; y += gap) ctx.fillRect(x, y, 1.4, 1.4);
    }
  }

  function drawDangerLine() {
    var hot = overflowTimer > 0;
    ctx.save();
    ctx.setLineDash([7 * S, 7 * S]);
    ctx.lineWidth = Math.max(1, 1.5 * S);
    ctx.strokeStyle = hot
      ? 'rgba(255,77,94,' + (0.55 + 0.45 * Math.sin(performance.now() / 90)) + ')'
      : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.moveTo(0, dangerY);
    ctx.lineTo(W, dangerY);
    ctx.stroke();
    ctx.restore();
  }

  function drawFlights() {
    flights.forEach(function (f) {
      var spec = { kind: 'division', div: f.div };
      if (f.t < FORM_TIME) {
        // Overshoot slightly on the way in, so the core lands with some weight.
        var k = f.t / FORM_TIME;
        var scale = 1 + 0.18 * Math.sin(k * Math.PI);
        paintTile(ctx, spec, f.x, f.y, f.r * scale * Math.min(1, k * 2.4), 0);
        return;
      }
      var k2 = Math.min(1, (f.t - FORM_TIME) / FLY_TIME);
      var shrink = 1 - k2 * 0.72;
      var trailColor = rgba(DIVISIONS[f.div].color, 0.3 * (1 - k2));
      ctx.save();
      ctx.strokeStyle = trailColor;
      ctx.lineWidth = f.r * shrink * 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(f.x0, f.y0);
      ctx.lineTo(f.x, f.y);
      ctx.stroke();
      ctx.restore();
      paintTile(ctx, spec, f.x, f.y, f.r * shrink, 0, 1 - k2 * 0.25);
    });
  }

  function drawAimer() {
    var r = radiusFor(currentSpec.kind);
    var color = platformById(currentSpec.platformId).color;
    ctx.save();
    ctx.setLineDash([5 * S, 6 * S]);
    ctx.strokeStyle = rgba(color, 0.3);
    ctx.lineWidth = Math.max(1, 1.2 * S);
    ctx.beginPath();
    ctx.moveTo(aimX, dropY + r);
    ctx.lineTo(aimX, H);
    ctx.stroke();
    ctx.restore();
    paintTile(ctx, currentSpec, aimX, dropY, r, 0, 0.95);
  }

  function drawUclEvent() {
    var p = Math.min(1, uclEvent.t / 1.8);
    var size = 120 * S * (0.4 + p * 1.2);
    ctx.save();
    ctx.globalAlpha = 1 - p * p;
    ctx.translate(uclEvent.cx, uclEvent.cy);
    for (var i = 0; i < 3; i++) {
      var ring = size * (0.6 + p * (1.1 + i * 0.6));
      ctx.beginPath();
      ctx.arc(0, 0, ring, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1, 3 * S * (1 - p));
      ctx.strokeStyle = rgba(i % 2 ? '#23C4D8' : '#6BBF4E', 0.5 * (1 - p));
      ctx.stroke();
    }
    paintUclMark(ctx, size);
    ctx.restore();
  }

  // Loud for the first few seconds, then it settles just under the dotted line
  // as a permanent watermark. Drawn before the tiles, so play always covers it.
  function drawHint() {
    var alpha;
    if (hintAge < HINT_LOUD) alpha = 1;
    else if (hintAge < HINT_LOUD + HINT_FADE) {
      alpha = 1 - (1 - HINT_IDLE) * ((hintAge - HINT_LOUD) / HINT_FADE);
    } else alpha = HINT_IDLE;

    var y = dangerY + 30 * S;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 ' + 15 * S + 'px Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText('CLOUD  +  DATA  =  DATA PRODUCT', W / 2, y);
    ctx.font = '600 ' + 11.5 * S + 'px Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(142,160,181,0.95)';
    ctx.fillText('2 products = a core, flying into UCL above', W / 2, y + 22 * S);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ *
   * Round flow
   * ------------------------------------------------------------------ */

  // Keep clouds and data platforms roughly balanced, otherwise one kind piles up
  // with nothing to pair against.
  function pickSpec() {
    var clouds = 0;
    var datas = 0;
    bodies.forEach(function (b) {
      if (b.kind === 'cloud') clouds += 1;
      else if (b.kind === 'data') datas += 1;
    });

    var wantCloud;
    if (clouds > datas + 1) wantCloud = false;
    else if (datas > clouds + 1) wantCloud = true;
    else wantCloud = Math.random() < 0.55;

    var pool = wantCloud ? CLOUDS : DATAS;
    return {
      kind: wantCloud ? 'cloud' : 'data',
      platformId: pool[Math.floor(Math.random() * pool.length)].id
    };
  }

  // reuseIdentity is for restart and replay, where the player already signed in.
  function startGame(nextMode, reuseIdentity) {
    if (!(reuseIdentity && store.lastName) && !captureIdentity()) return;

    mode = nextMode;
    bodies = [];
    particles = [];
    floaters = [];
    flights = [];
    clearing = null;
    uclEvent = null;
    score = 0;
    comboCount = 0;
    comboTimer = 0;
    overflowTimer = 0;
    dropTimer = 0;
    shake = 0;
    flash = 0;
    hintAge = 0;
    timeLeft = SPRINT_SECONDS;
    stats = { platforms: 0, products: 0, cores: 0, ucl: 0 };
    divisionCounts = [0, 0, 0, 0];
    collected = [false, false, false, false];
    railDirty = true;
    currentSpec = pickSpec();
    nextSpec = pickSpec();
    aimX = W / 2;
    state = 'playing';

    elTimerWrap.hidden = mode !== 'sprint';
    elPause.hidden = false;
    hideOverlays();
    audio.unlock();
    updateHud();
    updateRail();
    renderMiniRank();
    paintNext();
  }

  function endRound(reason) {
    if (state === 'over') return;
    state = 'over';
    elPause.hidden = true;
    audio.over();

    // Record locally first so the result screen is never waiting on the network,
    // then let the shared board overwrite it with the authoritative ordering.
    var rank = score > 0 ? submitScore(score, stats.ucl) : 0;
    saveStore();

    var overStatus = $('over-status');
    if (score > 0) {
      overStatus.hidden = false;
      overStatus.textContent = 'Saving to the shared board…';
      overStatus.classList.remove('is-shared');
      pushScoreRemote(score, stats.ucl, divisionCounts.slice()).then(function (ok) {
        if (ok) {
          var index = store[mode].findIndex(function (entry) {
            return entry.name === store.lastName && entry.score === score;
          });
          $('over-rank').textContent = index >= 0 ? '#' + (index + 1) : '—';
          overStatus.textContent = 'Saved to the shared board';
          overStatus.classList.add('is-shared');
        } else {
          overStatus.textContent = 'Saved on this device only';
        }
        updateHud();
        renderMiniRank();
        renderLeaderboard();
      });
    } else {
      overStatus.hidden = true;
    }

    $('over-eyebrow').textContent = reason === 'time' ? 'Time up' : 'Stack overflow';
    $('over-title').textContent = store.lastName + ', ' +
      (stats.ucl > 0 ? 'you reached UCL' : 'round complete');
    $('over-score').textContent = score;
    $('over-ucl').textContent = stats.ucl;
    $('over-rank').textContent = rank ? '#' + rank : '—';
    $('over-blurb').textContent = stats.ucl > 0
      ? 'You filled all four UCL slots ' + stats.ucl + (stats.ucl === 1 ? ' time' : ' times') +
        ' from ' + stats.products + ' data products, playing for ' +
        DIVISIONS[store.lastDivision].name + '.'
      : 'You built ' + stats.products + ' data products and ' + stats.cores +
        ' division cores. Fill all four UCL slots and the whole board converts into points.';
    renderStandings($('over-standings'), divisionCounts, 'This round');

    updateHud();
    renderMiniRank();
    showOverlay('over');
  }

  function dropTile() {
    if (state !== 'playing' || dropTimer > 0 || !currentSpec) return;
    var r = radiusFor(currentSpec.kind);
    var body = makeBody(currentSpec, clamp(aimX, r, W - r), dropY);
    body.spawn = 1;
    bodies.push(body);
    stats.platforms += 1;
    dropTimer = DROP_COOLDOWN;
    currentSpec = nextSpec;
    nextSpec = pickSpec();
    railDirty = true;
    audio.drop();
    paintNext();
  }

  function updateRound(dt) {
    if (dropTimer > 0) dropTimer = Math.max(0, dropTimer - dt);

    if (mode === 'sprint') {
      timeLeft = Math.max(0, timeLeft - dt);
      if (timeLeft <= 0) { endRound('time'); return; }
    }

    var overflowing = bodies.some(function (b) {
      if (b.y - b.r > dangerY) return false;
      if (b.age < 1.1) return false;
      return Math.abs(b.vy) < 26 * S && Math.abs(b.vx) < 26 * S;
    });

    overflowTimer = overflowing ? overflowTimer + dt : 0;
    if (overflowTimer > OVERFLOW_LIMIT) endRound('overflow');

    updateTimerDisplay();
    if (railDirty) updateRail();
  }

  /* ------------------------------------------------------------------ *
   * Player identity
   * ------------------------------------------------------------------ */

  function captureIdentity() {
    var input = $('start-name');
    var name = (input.value || '').trim().slice(0, 14);
    if (!name) {
      $('start-error').hidden = false;
      input.focus();
      return false;
    }
    $('start-error').hidden = true;
    store.lastName = name;
    store.lastDivision = parseInt($('start-division').value, 10) || 0;
    saveStore();
    updatePlayerChip();
    return true;
  }

  function updatePlayerChip() {
    if (!store.lastName) {
      elPlayerChip.hidden = true;
      return;
    }
    elPlayerChip.hidden = false;
    elPlayerChip.innerHTML = '';
    var strong = document.createElement('b');
    strong.textContent = store.lastName;
    elPlayerChip.appendChild(strong);
    elPlayerChip.appendChild(
      document.createTextNode(' · ' + DIVISIONS[store.lastDivision].abbr));
  }

  function goToStart(clearName) {
    state = 'menu';
    elPause.hidden = true;
    if (clearName) {
      $('start-name').value = '';
      elPlayerChip.hidden = true;
    }
    $('start-error').hidden = true;
    showOverlay('start');
    setTimeout(function () { $('start-name').focus(); }, 80);
  }

  /* ------------------------------------------------------------------ *
   * UI
   * ------------------------------------------------------------------ */

  function updateHud() {
    elScore.textContent = score;
    elBest.textContent = Math.max(bestScore(), score);
    elUcl.textContent = stats.ucl;
    $('total-platforms').textContent = stats.platforms;
    $('total-products').textContent = stats.products;
    $('total-cores').textContent = stats.cores;
    $('word-platforms').textContent = stats.platforms === 1 ? 'platform' : 'platforms';
    $('word-products').textContent = stats.products === 1 ? 'data product' : 'data products';
    $('word-cores').textContent = stats.cores === 1 ? 'core' : 'cores';
  }

  function updateTimerDisplay() {
    if (mode !== 'sprint') return;
    var total = Math.ceil(timeLeft);
    var m = Math.floor(total / 60);
    var s = total % 60;
    elTimer.textContent = m + ':' + (s < 10 ? '0' : '') + s;
    elTimerWrap.classList.toggle('is-urgent', total <= 10);
  }

  var railChips = [];

  function buildRail() {
    railChips = DIVISIONS.map(function (division) {
      var chip = document.createElement('div');
      chip.className = 'divchip';
      chip.style.setProperty('--tint', division.color);
      chip.title = division.name + ' — data products built, and its UCL slot';

      var name = document.createElement('span');
      name.className = 'divchip-name';
      var full = document.createElement('span');
      full.className = 'divchip-full';
      full.textContent = division.name;
      var abbr = document.createElement('span');
      abbr.className = 'divchip-abbr';
      abbr.textContent = division.abbr;
      name.appendChild(full);
      name.appendChild(abbr);

      var count = document.createElement('span');
      count.className = 'divchip-count';
      count.textContent = '0';

      var mark = document.createElement('span');
      mark.className = 'divchip-mark';
      mark.textContent = '\u2B22';

      chip.appendChild(name);
      chip.appendChild(count);
      chip.appendChild(mark);
      divrailEl.appendChild(chip);
      return { chip: chip, count: count };
    });
  }

  function updateRail() {
    railDirty = false;
    var filled = 0;
    for (var i = 0; i < railChips.length; i++) {
      railChips[i].count.textContent = divisionCounts[i];
      railChips[i].chip.classList.toggle('is-collected', collected[i]);
      if (collected[i]) filled += 1;
    }
    elSlots.textContent = filled + '/4';
    updateHud();
  }

  function paintNext() {
    var size = nextCanvas.width;
    nextCtx.clearRect(0, 0, size, size);
    if (nextSpec) paintTile(nextCtx, nextSpec, size / 2, size / 2, size / 2 - 3, 0);
  }

  function tileChip(spec, text) {
    var node = document.createElement('span');
    node.className = 'tile-chip';
    if (text) {
      node.classList.add('is-text');
      node.textContent = text;
      if (spec && spec.color) {
        node.style.color = spec.color;
        node.style.borderColor = spec.color;
      }
      return node;
    }
    var img = document.createElement('img');
    img.src = spec.img;
    img.alt = spec.label;
    node.appendChild(img);
    node.title = spec.label;
    return node;
  }

  function label(text) {
    var node = document.createElement('span');
    node.textContent = text;
    return node;
  }

  function buildRecipe(container) {
    container.innerHTML = '';

    var row1 = document.createElement('div');
    row1.className = 'recipe-row';
    CLOUDS.forEach(function (cloud) { row1.appendChild(tileChip(cloud)); });
    row1.appendChild(label('+'));
    DATAS.forEach(function (data) { row1.appendChild(tileChip(data)); });
    row1.appendChild(label('='));
    row1.appendChild(tileChip({ color: '#23C4D8' }, 'DP'));
    container.appendChild(row1);

    var row2 = document.createElement('div');
    row2.className = 'recipe-row';
    row2.appendChild(tileChip({ color: '#23C4D8' }, 'DP'));
    row2.appendChild(label('+'));
    row2.appendChild(tileChip({ color: '#23C4D8' }, 'DP'));
    row2.appendChild(label('same division ='));
    row2.appendChild(tileChip({ color: DIVISIONS[2].color }, 'CORE'));
    container.appendChild(row2);

    var row3 = document.createElement('div');
    row3.className = 'recipe-row';
    DIVISIONS.forEach(function (division) {
      row3.appendChild(tileChip({ color: division.color }, division.short.slice(0, 2)));
    });
    row3.appendChild(label('='));
    row3.appendChild(tileChip({ color: '#6BBF4E' }, 'UCL'));
    row3.appendChild(label('board cleared for points'));
    container.appendChild(row3);
  }

  /* ------------------------------------------------------------------ *
   * Tile guide — the same artwork the board uses, so nothing is ambiguous
   * ------------------------------------------------------------------ */

  var legendTiles = [];

  function legendItem(spec, title, subtitle, big) {
    var item = document.createElement('div');
    item.className = 'legend-item' + (big ? ' is-big' : '');

    var tile = document.createElement('canvas');
    var size = big ? 112 : 88;
    tile.width = size;
    tile.height = size;

    var name = document.createElement('span');
    name.className = 'legend-name';
    name.appendChild(document.createTextNode(title));
    if (subtitle) {
      var sub = document.createElement('span');
      sub.className = 'legend-sub';
      sub.textContent = subtitle;
      name.appendChild(sub);
    }

    item.appendChild(tile);
    item.appendChild(name);
    legendTiles.push({ canvas: tile, spec: spec });
    return item;
  }

  function legendGroup(title) {
    var group = document.createElement('div');
    group.className = 'legend-group';
    var heading = document.createElement('span');
    heading.className = 'legend-title';
    heading.textContent = title;
    group.appendChild(heading);
    return group;
  }

  function buildLegend() {
    legendTiles = [];
    legendEl.innerHTML = '';

    var cloudGroup = legendGroup('Cloud platforms');
    CLOUDS.forEach(function (cloud) {
      cloudGroup.appendChild(
        legendItem({ kind: 'cloud', platformId: cloud.id }, cloud.label, ''));
    });
    legendEl.appendChild(cloudGroup);

    var dataGroup = legendGroup('Data platforms');
    DATAS.forEach(function (data) {
      dataGroup.appendChild(
        legendItem({ kind: 'data', platformId: data.id }, data.label, ''));
    });
    legendEl.appendChild(dataGroup);

    var builtGroup = legendGroup('What they build');
    builtGroup.appendChild(legendItem({ kind: 'product', div: 0 },
      'Data Product', 'Cloud + data', true));
    builtGroup.appendChild(legendItem({ kind: 'division', div: 2 },
      'Division core', '2 products, same division', true));
    legendEl.appendChild(builtGroup);

    paintLegend();
  }

  function paintLegend() {
    legendTiles.forEach(function (item) {
      var c = item.canvas.getContext('2d');
      var size = item.canvas.width;
      c.clearRect(0, 0, size, size);
      paintTile(c, item.spec, size / 2, size / 2, size / 2 - 3, 0);
    });
  }

  function allImagesReady() {
    return CLOUDS.concat(DATAS).every(function (platform) {
      return ready(images[platform.id]);
    });
  }

  // Compact always-on-screen top three, for the booth display.
  function renderMiniRank() {
    var container = minirankEl;
    container.innerHTML = '';

    var title = document.createElement('span');
    title.className = 'minirank-title';
    title.textContent = 'Top ' + (mode === 'sprint' ? '90s sprint' : 'endless');
    container.appendChild(title);

    var list = store[mode].slice(0, 3);
    if (!list.length) {
      var empty = document.createElement('span');
      empty.className = 'minirank-empty';
      empty.textContent = 'No scores yet.';
      container.appendChild(empty);
      return;
    }

    list.forEach(function (entry, index) {
      var division = DIVISIONS[entry.division] || DIVISIONS[0];
      var row = document.createElement('div');
      row.className = 'minirank-row';
      row.style.borderLeftColor = division.color;

      var rank = document.createElement('span');
      rank.textContent = index + 1;
      var name = document.createElement('span');
      name.className = 'minirank-name';
      name.textContent = entry.name;
      name.title = division.name;
      var points = document.createElement('span');
      points.className = 'minirank-points';
      points.textContent = entry.score;

      row.appendChild(rank);
      row.appendChild(name);
      row.appendChild(points);
      container.appendChild(row);
    });
  }

  function renderStandings(container, values, caption) {
    container.innerHTML = '';
    var max = Math.max.apply(null, values.concat([1]));
    DIVISIONS.forEach(function (division, index) {
      var row = document.createElement('div');
      row.className = 'standing';

      var bar = document.createElement('div');
      bar.className = 'standing-bar';
      var fill = document.createElement('div');
      fill.className = 'standing-fill';
      fill.style.width = Math.max(3, (values[index] / max) * 100) + '%';
      fill.style.background = 'linear-gradient(90deg,' + rgba(division.color, 0.9) + ',' +
        rgba(division.color, 0.45) + ')';
      var text = document.createElement('span');
      text.className = 'standing-text';
      text.textContent = division.name;
      bar.appendChild(fill);
      bar.appendChild(text);

      var value = document.createElement('span');
      value.className = 'standing-value';
      value.textContent = values[index];

      row.appendChild(bar);
      row.appendChild(value);
      container.appendChild(row);
    });
    if (caption) container.setAttribute('aria-label', caption);
  }

  /* ------------------------------------------------------------------ *
   * Leaderboard UI
   * ------------------------------------------------------------------ */

  var boardTab = 'sprint';

  function renderLeaderboard() {
    var list = store[boardTab];
    var target = $('score-list');
    target.innerHTML = '';

    if (!list.length) {
      var empty = document.createElement('li');
      empty.className = 'scores-empty';
      empty.textContent = 'No scores yet. Be the first to unify the stack.';
      target.appendChild(empty);
    } else {
      list.forEach(function (entry, index) {
        var division = DIVISIONS[entry.division] || DIVISIONS[0];
        var row = document.createElement('li');
        row.className = 'score-row';
        row.style.borderLeftColor = division.color;
        if (entry.name === store.lastName) row.classList.add('is-you');

        var rank = document.createElement('span');
        rank.className = 'score-rank';
        rank.textContent = index + 1;

        var name = document.createElement('span');
        name.className = 'score-name';
        name.textContent = entry.name;
        var sub = document.createElement('span');
        sub.className = 'score-div';
        sub.textContent = division.name + (entry.ucl ? ' · ' + entry.ucl + ' UCL' : '');
        name.appendChild(sub);

        var points = document.createElement('span');
        points.className = 'score-points';
        points.textContent = entry.score;

        row.appendChild(rank);
        row.appendChild(name);
        row.appendChild(points);
        target.appendChild(row);
      });
    }

    renderStandings($('standings'), store.divisionTotals, 'All-time data products per division');
  }

  // keepRound is for the pause screen, where the round is already suspended and
  // closing the leaderboard should drop the player back into it.
  function openLeaderboard(keepRound) {
    boardTab = mode;
    Array.prototype.forEach.call($('board-tabs').children, function (tab) {
      tab.classList.toggle('is-active', tab.dataset.board === boardTab);
    });
    renderLeaderboard();
    updateBoardStatus();
    if (state === 'playing') pauseGame(true);
    else resumeAfterOverlay = keepRound === true;
    showOverlay('board');
    refreshRemote().then(renderLeaderboard);
  }

  function buildDivisionSelect() {
    var select = $('start-division');
    select.innerHTML = '';
    DIVISIONS.forEach(function (division, index) {
      var option = document.createElement('option');
      option.value = String(index);
      option.textContent = division.name;
      select.appendChild(option);
    });
    select.value = String(store.lastDivision);
  }

  /* ------------------------------------------------------------------ *
   * Overlays
   * ------------------------------------------------------------------ */

  var resumeAfterOverlay = false;

  function showOverlay(name) {
    hideOverlays();
    overlays[name].classList.add('is-visible');
  }

  function hideOverlays() {
    Object.keys(overlays).forEach(function (key) {
      overlays[key].classList.remove('is-visible');
    });
  }

  function pauseGame(silent) {
    if (state !== 'playing') return;
    state = 'paused';
    pointerActive = false;
    resumeAfterOverlay = !!silent;
    if (!silent) showOverlay('pause');
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    hideOverlays();
  }

  /* ------------------------------------------------------------------ *
   * Input
   * ------------------------------------------------------------------ */

  function clamp(value, min, max) { return value < min ? min : value > max ? max : value; }

  function aimTo(event) {
    var rect = canvas.getBoundingClientRect();
    var r = radiusFor(currentSpec.kind);
    aimX = clamp(clamp(event.clientX - rect.left, 0, rect.width), r, W - r);
  }

  canvas.addEventListener('pointerdown', function (event) {
    if (state !== 'playing') return;
    pointerActive = true;
    canvas.setPointerCapture(event.pointerId);
    aimTo(event);
  });

  canvas.addEventListener('pointermove', function (event) {
    if (state !== 'playing' || !pointerActive) return;
    aimTo(event);
  });

  canvas.addEventListener('pointerup', function (event) {
    if (state !== 'playing' || !pointerActive) return;
    pointerActive = false;
    aimTo(event);
    dropTile();
  });

  canvas.addEventListener('pointercancel', function () { pointerActive = false; });

  window.addEventListener('keydown', function (event) {
    if (state !== 'playing') return;
    var step = 16 * S;
    var r = radiusFor(currentSpec.kind);
    if (event.key === 'ArrowLeft') aimX = clamp(aimX - step, r, W - r);
    else if (event.key === 'ArrowRight') aimX = clamp(aimX + step, r, W - r);
    else if (event.key === ' ' || event.key === 'ArrowDown') { event.preventDefault(); dropTile(); }
    else if (event.key === 'Escape') pauseGame(false);
  });

  $('btn-play-sprint').addEventListener('click', function () { startGame('sprint'); });
  $('btn-play-endless').addEventListener('click', function () { startGame('endless'); });
  $('start-name').addEventListener('keydown', function (event) {
    if (event.key === 'Enter') startGame('sprint');
  });
  $('start-name').addEventListener('input', function () { $('start-error').hidden = true; });

  $('btn-how').addEventListener('click', function () { showOverlay('help'); });
  $('btn-help-close').addEventListener('click', function () { showOverlay('start'); });
  $('btn-pause').addEventListener('click', function () { pauseGame(false); });
  $('btn-resume').addEventListener('click', resumeGame);
  $('btn-restart').addEventListener('click', function () { startGame(mode, true); });
  $('btn-quit').addEventListener('click', function () { state = 'playing'; endRound('overflow'); });
  $('btn-again').addEventListener('click', function () { startGame(mode, true); });
  $('btn-home').addEventListener('click', function () { goToStart(true); });

  $('btn-leaderboard').addEventListener('click', function () { openLeaderboard(false); });
  $('btn-see-board').addEventListener('click', function () { openLeaderboard(false); });
  $('btn-start-board').addEventListener('click', function () { openLeaderboard(false); });
  $('btn-pause-board').addEventListener('click', function () { openLeaderboard(true); });

  $('btn-board-close').addEventListener('click', function () {
    if (resumeAfterOverlay) {
      resumeAfterOverlay = false;
      resumeGame();
    } else if (state === 'over') {
      showOverlay('over');
    } else {
      showOverlay('start');
    }
  });

  Array.prototype.forEach.call($('board-tabs').children, function (tab) {
    tab.addEventListener('click', function () {
      boardTab = tab.dataset.board;
      Array.prototype.forEach.call($('board-tabs').children, function (other) {
        other.classList.toggle('is-active', other === tab);
      });
      renderLeaderboard();
    });
  });

  $('sound-toggle').addEventListener('click', function () {
    audio.enabled = !audio.enabled;
    this.querySelector('[data-sound-on]').hidden = !audio.enabled;
    this.querySelector('[data-sound-off]').hidden = audio.enabled;
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseGame(false);
  });

  /* ------------------------------------------------------------------ *
   * Layout
   * ------------------------------------------------------------------ */

  function applyLayoutMode() {
    if (desktopQuery.matches) {
      sidebarEl.appendChild(hudEl);
      sidebarEl.appendChild(divrailEl);
      sidebarEl.appendChild(totalsEl);
      sidebarEl.appendChild(minirankEl);
      sidebarEl.appendChild(recipeEl);
    } else {
      appEl.insertBefore(hudEl, layoutEl);
      appEl.insertBefore(divrailEl, layoutEl);
      appEl.insertBefore(totalsEl, trackbarEl);
      // The sidebar is hidden on phones, which is what keeps these two off-screen.
      sidebarEl.appendChild(minirankEl);
      sidebarEl.appendChild(recipeEl);
    }
  }

  function layout() {
    var rect = stage.getBoundingClientRect();
    var maxBoardWidth = desktopQuery.matches ? 580 : 470;
    var availW = Math.min(rect.width, maxBoardWidth);
    var availH = Math.max(rect.height, 260);
    var aspect = clamp(availH / availW, ASPECT_MIN, ASPECT_MAX);

    var width = availW;
    var height = width * aspect;
    if (height > availH) {
      height = availH;
      width = height / aspect;
    }
    width = Math.max(200, Math.floor(width));
    height = Math.floor(width * aspect);

    var factor = W > 0 ? width / W : 1;
    W = width;
    H = height;
    S = W / REF_W;
    dropY = REF_DROP_Y * S;
    dangerY = REF_DANGER_Y * S;

    boardEl.style.width = W + 'px';
    boardEl.style.height = H + 'px';

    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (factor !== 1) {
      bodies.forEach(function (b) {
        b.x *= factor;
        b.y *= factor;
        b.vx *= factor;
        b.vy *= factor;
        rescaleBody(b);
        clampToBoard(b);
      });
      flights.forEach(function (f) {
        f.x *= factor;
        f.y *= factor;
        f.x0 *= factor;
        f.y0 *= factor;
        f.r = radiusFor('division');
        if (f.launched) {
          var target = slotTarget(f.div);
          f.x1 = target.x;
          f.y1 = target.y;
        }
      });
      aimX *= factor;
    } else if (aimX === 0) {
      aimX = W / 2;
    }
    paintNext();
  }

  function onBreakpoint() {
    applyLayoutMode();
    layout();
  }

  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', function () { setTimeout(layout, 120); });
  if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', onBreakpoint);
  else desktopQuery.addListener(onBreakpoint);

  /* ------------------------------------------------------------------ *
   * Loop
   * ------------------------------------------------------------------ */

  var last = performance.now();
  var accumulator = 0;
  var legendPainted = false;

  function frame(now) {
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    // The legend is drawn with the real tile artwork, so it waits for the SVGs.
    if (!legendPainted && allImagesReady()) {
      paintLegend();
      paintNext();
      legendPainted = true;
    }

    if (state === 'playing') {
      accumulator += dt;
      var steps = 0;
      while (accumulator >= DT && steps < 8) {
        stepPhysics(DT);
        resolveMerges();
        accumulator -= DT;
        steps += 1;
      }
      updateFlights(dt);
      updateRound(dt);
    } else {
      accumulator = 0;
    }

    updateEffects(dt);
    render();
    requestAnimationFrame(frame);
  }

  loadStore();
  buildRail();
  buildLegend();
  buildRecipe(recipeEl);
  buildRecipe($('recipe-start'));
  buildRecipe($('recipe-help'));
  buildDivisionSelect();
  $('start-name').value = store.lastName;
  updatePlayerChip();
  applyLayoutMode();
  layout();
  updateRail();
  updateTimerDisplay();
  renderMiniRank();
  renderStandings($('standings'), store.divisionTotals, 'All-time data products per division');
  updateBoardStatus();
  refreshRemote().then(renderLeaderboard);
  requestAnimationFrame(frame);
})();
