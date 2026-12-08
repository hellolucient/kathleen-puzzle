/* Princess Kathleen.
   Each pose is a full painted drawing, so her arms always belong to that pose.
   The resting pose has both arms at her sides. Dance is the cheer drawing
   on its own: two arms up, and the old cheek hand is never drawn on top. */
(function (global) {
  "use strict";

  var MOOD_LEN = {
    idle: 0, walk: 0, talk: 0, listen: 0,
    giggle: 1.5, pat: 1.1, surprise: 1.05, yawn: 2.6, dance: 4.6,
    chop: 1.15, stir: 2.3, whisk: 2.1, crack: 1.9, flip: 2.2, bake: 2.6,
    yum: 1.7, yuck: 2.3, jump: 0.85, twirl: 1.15
  };

  var POSE = {
    idle: "base", talk: "base", pat: "base", listen: "listen",
    giggle: "giggle", surprise: "surprise", yawn: "yawn", dance: "dance",
    stir: "stir", whisk: "stir", crack: "crack", flip: "flip", bake: "tray",
    yum: "giggle", yuck: "yuck", chop: "base", walk: "walkA",
    jump: "base", twirl: "base"
  };

  var EYES = [[386, 304, 16, 13], [468, 290, 18, 13]];

  function easeOut(t) {
    t = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - t, 3);
  }

  function Kathleen(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: true });
    this.meta = null;
    this.images = {};
    this.t = 0;
    this.mood = "idle";
    this.moodT = 0;
    this.moodLen = 0;
    this.viseme = "";
    this.poseKey = "base";
    this.prevKey = "";
    this.fade = 1;
    this.customPlace = false;
    this.footX = 0;
    this.footY = 0;
    this.pixelH = 600;
    this.dpr = 1;
    this.viewW = 1;
    this.viewH = 1;
    this.ready = null;
    this._raf = 0;
    this._last = 0;
    this.bits = [];
    this.mouth = 0;
    this.mouthTarget = 0;
    this.blink = 0;
    this.blinkWait = 1.1;
  }

  Kathleen.prototype.load = function (base) {
    var self = this;
    base = base || "assets/poses/";
    this.ready = fetch(base + "poses.json").then(function (r) { return r.json(); }).then(function (meta) {
      self.meta = meta;
      var names = Object.keys(meta.poses);
      return Promise.all(names.map(function (name) {
        return new Promise(function (resolve, reject) {
          var img = new Image();
          img.onload = function () { self.images[name] = img; resolve(); };
          img.onerror = function () { reject(new Error(name)); };
          img.src = base + meta.poses[name];
        });
      }));
    });
    return this.ready;
  };

  Kathleen.prototype.resize = function () {
    var canvas = this.canvas;
    var r = canvas.getBoundingClientRect();
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvas.width = Math.round(Math.max(1, r.width) * dpr);
    canvas.height = Math.round(Math.max(1, r.height) * dpr);
    this.dpr = dpr;
    this.viewW = Math.max(1, r.width);
    this.viewH = Math.max(1, r.height);
    if (!this.customPlace) {
      this.pixelH = this.viewH * 0.92;
      this.footX = this.viewW * 0.5;
      this.footY = this.viewH * 0.98;
    }
  };

  Kathleen.prototype.place = function (footX, footY, pixelH) {
    this.customPlace = true;
    this.footX = footX;
    this.footY = footY;
    this.pixelH = pixelH;
  };

  Kathleen.prototype.setMood = function (name) {
    if (!MOOD_LEN.hasOwnProperty(name)) name = "idle";
    if (this.mood === name) {
      if (name === "walk" || name === "idle" || name === "talk" || name === "listen") return;
      this.moodT = 0;
      return;
    }
    this.mood = name;
    this.moodT = 0;
    this.moodLen = MOOD_LEN[name] || 0;
  };

  Kathleen.prototype.setViseme = function (name) {
    this.viseme = name || "";
  };

  Kathleen.prototype.setMouth = function (amount) {
    this.mouthTarget = Math.max(0, Math.min(1, amount || 0));
  };

  Kathleen.prototype.burst = function (kind) {
    var n = kind === "steam" ? 8 : 14;
    for (var i = 0; i < n; i++) {
      this.bits.push({
        kind: kind,
        x: (Math.random() - 0.5) * 80,
        y: kind === "steam" ? 40 : -20 - Math.random() * 40,
        vx: (Math.random() - 0.5) * (kind === "steam" ? 18 : 70),
        vy: kind === "steam" ? -30 - Math.random() * 40 : -80 - Math.random() * 90,
        life: 0.7 + Math.random() * 0.5,
        age: 0,
        s: 4 + Math.random() * 7,
        hue: kind === "steam" ? 200 : (Math.random() * 40 + 330)
      });
    }
  };

  Kathleen.prototype.zoneAt = function (px, py) {
    if (!this.meta) return null;
    var s = this.pixelH / this.meta.h;
    var x = (px - this.footX) / s + this.meta.w / 2;
    var y = (py - this.footY) / s + (this.meta.h - 18);
    if (x < 80 || x > this.meta.w - 80 || y < 40 || y > this.meta.h) return null;
    if (y < 340) return "head";
    if (y < 620) return "tummy";
    if (y > 900) return "feet";
    return "body";
  };

  Kathleen.prototype.currentPose = function () {
    var m = this.mood;
    if (m === "walk") return (Math.floor(this.moodT * 3.1) % 2) ? "walkB" : "walkA";
    return POSE[m] || "base";
  };

  Kathleen.prototype.motion = function (dt) {
    this.t += dt;
    this.moodT += dt;
    if (this.moodLen && this.moodT >= this.moodLen) {
      this.mood = "idle";
      this.moodLen = 0;
    }
    var key = this.currentPose();
    if (key !== this.poseKey) {
      this.prevKey = this.poseKey;
      this.poseKey = key;
      this.fade = 0;
    }
    this.fade = Math.min(1, this.fade + dt / 0.22);
    this.mouth += (this.mouthTarget - this.mouth) * Math.min(1, dt * 12);
    if (this.mood !== "talk") this.mouthTarget = 0;
    this.blinkWait -= dt;
    if (this.blinkWait <= 0 && (this.mood === "idle" || this.mood === "listen")) {
      this.blink = 0.001;
      this.blinkWait = 2.6 + Math.random() * 2.2;
    }
    if (this.blink > 0) {
      this.blink += dt / 0.16;
      if (this.blink >= 1) this.blink = 0;
    }
    var i = this.bits.length;
    while (i--) {
      var b = this.bits[i];
      b.age += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += (b.kind === "steam" ? -12 : 40) * dt;
      if (b.age > b.life) this.bits.splice(i, 1);
    }
  };

  function poseMotion(mood, t, moodT) {
    var u = moodT;
    var bob = Math.sin(t * 1.7) * 10;
    var sway = Math.sin(t * 0.85) * 0.04 + Math.sin(t * 0.31) * 0.028;
    var breath = 1 + Math.sin(t * 1.55) * 0.022;
    var look = Math.sin(t * 0.37) * 18 + Math.sin(t * 0.17) * 8;
    var sx = 1, sy = 1, jump = 0, spin = 0;
    if (mood === "walk") {
      var step = (moodT * 3.1) % 1;
      bob = Math.sin(step * Math.PI) * -16;
      sway = Math.sin(moodT * 6.2) * 0.05;
      look = 0;
    } else if (mood === "listen") {
      sway += 0.07;
      bob = Math.sin(t * 2.4) * 7;
      look = 10 + Math.sin(t * 1.3) * 6;
    } else if (mood === "giggle" || mood === "yum") {
      var g = Math.sin(u * 22);
      sx = 1.06;
      sy = 0.92;
      bob = Math.abs(g) * -12;
      sway = g * 0.07;
    } else if (mood === "surprise") {
      var hop = Math.sin(Math.min(1, u / 0.34) * Math.PI);
      jump = hop * -48 * easeOut(Math.min(1, u / 0.2));
      sy = 1 + hop * 0.08;
      sx = 1 - hop * 0.05;
    } else if (mood === "jump") {
      var jp = Math.sin(Math.min(1, u / 0.72) * Math.PI);
      jump = -jp * 86;
      var land = u > 0.62 ? (u - 0.62) / 0.23 : 0;
      sx = 1 + jp * 0.05 + Math.max(0, land) * 0.08;
      sy = 1 - jp * 0.08 - Math.max(0, land) * 0.06;
    } else if (mood === "twirl") {
      var p = Math.min(1, u / 1.05);
      var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      spin = e * Math.PI * 2;
      sy = 1 + Math.sin(p * Math.PI) * 0.04;
      bob = Math.sin(p * Math.PI) * -10;
    } else if (mood === "dance") {
      var beat = Math.abs(Math.sin(u * 6.4));
      jump = -beat * 34;
      sx = 1 + beat * 0.05;
      sy = 1 - beat * 0.06;
      sway = Math.sin(u * 6.4) * 0.08;
    } else if (mood === "stir" || mood === "whisk") {
      var sp = mood === "whisk" ? 18 : 8;
      sway = Math.sin(u * sp) * 0.06;
      bob = Math.sin(u * sp * 2) * -8;
    } else if (mood === "crack") {
      var c = u < 0.45 ? easeOut(u / 0.45) : easeOut(1 - (u - 0.45) / 0.55);
      jump = -c * 18;
      sy = 1 + c * 0.05;
    } else if (mood === "flip") {
      var f = Math.sin(Math.min(1, u / 0.7) * Math.PI);
      jump = -f * 22;
      sway = -f * 0.05;
    } else if (mood === "bake") {
      var present = easeOut(Math.min(1, u / 0.35));
      bob = -present * 10;
      sy = 1 - present * 0.04;
    } else if (mood === "yuck") {
      sway = Math.sin(u * 18) * 0.06;
      sx = 0.96;
    } else if (mood === "yawn") {
      var open = Math.sin(Math.min(1, u / 2.2) * Math.PI);
      bob = open * 8;
      sy = 1 - open * 0.03;
      sway = open * 0.04;
    } else if (mood === "pat") {
      bob = 6 + Math.sin(u * 8) * 4;
      sway = Math.sin(u * 16) * 0.04;
    } else if (mood === "chop") {
      bob = Math.abs(Math.sin(u * 16)) * -10;
    }
    return { bob: bob, sway: sway, breath: breath, sx: sx, sy: sy, jump: jump, look: look, spin: spin };
  }

  function drawSprite(ctx, img, w, h, alpha) {
    if (!img || alpha < 0.02) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, 0, 0, w, h);
    ctx.restore();
  }

  Kathleen.prototype.draw = function () {
    if (!this.meta) return;
    var ctx = this.ctx;
    var meta = this.meta;
    var m = poseMotion(this.mood, this.t, this.moodT);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    var s = this.pixelH / meta.h;
    ctx.translate(this.footX, this.footY + m.jump);
    ctx.scale(s, s);
    ctx.translate(-meta.w / 2, -(meta.h - 18));

    ctx.save();
    ctx.translate(meta.w / 2, meta.h - 8);
    ctx.scale(1.1 - Math.min(0.2, Math.abs(m.jump) * 0.004), 1);
    ctx.fillStyle = "rgba(120, 60, 70, 0.18)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 150, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.translate(m.look, m.bob);
    ctx.translate(meta.w / 2, meta.h * 0.42);
    ctx.rotate(m.sway + m.spin);
    ctx.translate(-meta.w / 2, -meta.h * 0.42);
    ctx.translate(meta.w / 2, meta.h - 30);
    ctx.scale(m.sx, m.sy * m.breath);
    ctx.translate(-meta.w / 2, -(meta.h - 30));

    var cur = this.images[this.poseKey];
    var prev = this.images[this.prevKey];
    var poseAlpha = this.fade < 1 && prev ? easeOut(this.fade) : 1;
    if (prev && this.fade < 1) drawSprite(ctx, prev, meta.w, meta.h, 1 - poseAlpha);
    drawSprite(ctx, cur, meta.w, meta.h, poseAlpha);
    if (this.mouth > 0.03 && this.images.talk) {
      drawSprite(ctx, this.images.talk, meta.w, meta.h, this.mouth * poseAlpha);
    }
    if (this.blink > 0.04 && this.blink < 0.96 && cur && (this.mood === "idle" || this.mood === "listen")) {
      var shut = Math.sin(this.blink * Math.PI);
      var shift = shut * 16;
      var e;
      for (e = 0; e < EYES.length; e++) {
        var eye = EYES[e];
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(eye[0], eye[1], eye[2], eye[3] * (0.35 + 0.65 * (1 - shut)), 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(cur, 0, shift, meta.w, meta.h);
        ctx.restore();
      }
    }

    var i;
    for (i = 0; i < this.bits.length; i++) {
      var b = this.bits[i];
      var k = 1 - b.age / b.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, k);
      ctx.translate(meta.w / 2 + b.x, meta.h * 0.42 + b.y);
      if (b.kind === "steam") {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(0, 0, b.s * (1.2 - k * 0.3), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "hsl(" + b.hue + ", 80%, 62%)";
        ctx.rotate(b.age * 4);
        ctx.fillRect(-b.s * 0.15, -b.s, b.s * 0.3, b.s * 2);
        ctx.fillRect(-b.s, -b.s * 0.15, b.s * 2, b.s * 0.3);
      }
      ctx.restore();
    }
  };

  Kathleen.prototype.frame = function (now) {
    var dt = this._last ? Math.min(0.034, (now - this._last) / 1000) : 0.016;
    this._last = now;
    this.motion(dt);
    this.draw();
    var self = this;
    this._raf = global.requestAnimationFrame(function (t) { self.frame(t); });
  };

  Kathleen.prototype.start = function () {
    var self = this;
    if (this._raf) return;
    this.resize();
    this._raf = global.requestAnimationFrame(function (t) { self.frame(t); });
  };

  Kathleen.prototype.stop = function () {
    if (this._raf) global.cancelAnimationFrame(this._raf);
    this._raf = 0;
  };

  global.Kathleen = Kathleen;
})(window);
