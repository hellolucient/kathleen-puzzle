/* Princess Kathleen cutout rig.
   Parts are cut from the existing cartoon drawings (never a photograph).
   Bones: body, legs, head, braids. Eyes and mouth are separate layers. */
(function (global) {
  "use strict";

  var MOOD_LEN = {
    idle: 0, walk: 0, talk: 0,
    giggle: 1.2, pat: 1.0, surprise: 0.85, yawn: 2.5, dance: 4.4,
    chop: 1.35, stir: 1.7, whisk: 1.35, crack: 1.15, bake: 1.6,
    yum: 1.25, yuck: 1.35
  };

  function spring(b, target, k, damp, dt) {
    var a = b.a;
    b.v += (target - a) * k * dt;
    b.v *= Math.exp(-damp * dt);
    b.a = a + b.v * dt;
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
    this.blink = 0;
    this.nextBlink = 1.6;
    this.blinkHold = 0;
    this.bL = { a: 0, v: 0 };
    this.bR = { a: 0, v: 0 };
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
    this.pose = emptyPose();
  }

  function emptyPose() {
    return {
      bob: 0, sway: 0, breath: 1, squashX: 1, squashY: 1, jump: 0,
      headRot: 0, headY: 0, legL: 0, legR: 0,
      eye: 0, eyeKind: "blink", mouth: "", mouthSx: 1, mouthSy: 1,
      cheer: false, blush: 0
    };
  }

  Kathleen.prototype.load = function (base) {
    var self = this;
    base = base || "assets/parts/";
    this.ready = fetch(base + "parts.json").then(function (r) { return r.json(); }).then(function (meta) {
      self.meta = meta;
      var names = Object.keys(meta.parts);
      return Promise.all(names.map(function (name) {
        return new Promise(function (resolve, reject) {
          var img = new Image();
          img.onload = function () { self.images[name] = img; resolve(); };
          img.onerror = function () { reject(new Error(name)); };
          img.src = base + name + ".png";
        });
      }));
    });
    return this.ready;
  };

  Kathleen.prototype.resize = function () {
    var canvas = this.canvas;
    var r = canvas.getBoundingClientRect();
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var w = Math.max(1, r.width);
    var h = Math.max(1, r.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
    this.viewW = w;
    this.viewH = h;
    if (!this.customPlace) {
      this.pixelH = h * 0.94;
      this.footX = w * 0.5;
      this.footY = h * 0.99;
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
    this.mood = name;
    this.moodT = 0;
    this.moodLen = MOOD_LEN[name] || 0;
  };

  Kathleen.prototype.setViseme = function (name) {
    this.viseme = name || "";
  };

  Kathleen.prototype.zoneAt = function (px, py) {
    if (!this.meta) return null;
    var s = this.pixelH / this.meta.h;
    var x = (px - this.footX) / s + 224;
    var y = (py - this.footY) / s + this.meta.h;
    if (x < 70 || x > 390 || y < 20 || y > 770) return null;
    if (y < 205 && x > 125 && x < 325) return "head";
    if (y < 455 && x > 145 && x < 310) return "tummy";
    if (y > 690) return "feet";
    return "body";
  };

  Kathleen.prototype.update = function (dt) {
    this.t += dt;
    this.moodT += dt;
    if (this.moodLen && this.moodT >= this.moodLen) {
      this.mood = "idle";
      this.moodLen = 0;
    }
    var t = this.t;
    var m = this.mood;
    var u = this.moodLen ? Math.min(1, this.moodT / this.moodLen) : 0;
    var p = this.pose;
    p.bob = Math.sin(t * 1.7) * 3.2;
    p.sway = Math.sin(t * 0.85) * 0.028;
    p.breath = 1 + Math.sin(t * 1.55) * 0.012;
    p.squashX = 1;
    p.squashY = 1;
    p.jump = 0;
    p.headRot = Math.sin(t * 0.7) * 0.035;
    p.headY = Math.sin(t * 1.55) * 2.2;
    p.legL = Math.sin(t * 1.3) * 0.04;
    p.legR = -p.legL * 0.6;
    p.eye = 0;
    p.eyeKind = "blink";
    p.mouth = "";
    p.mouthSx = 1;
    p.mouthSy = 1;
    p.cheer = false;
    p.blush = 0;
    var fling = 0;

    if (m === "walk") {
      var w = t * 7.5;
      p.legL = Math.sin(w) * 0.42;
      p.legR = Math.sin(w + Math.PI) * 0.42;
      p.bob = Math.abs(Math.sin(w)) * -7;
      p.sway = Math.sin(w) * 0.05;
      p.headRot = Math.sin(w) * -0.04;
    } else if (m === "giggle") {
      var g = Math.sin(this.moodT * 28);
      p.squashX = 1.06;
      p.squashY = 0.94;
      p.headRot = g * 0.1;
      p.bob = Math.abs(g) * -6;
      p.eye = 0.78;
      p.eyeKind = "happy";
      p.mouth = "ah";
      p.mouthSx = 0.92;
      p.mouthSy = 0.85;
      p.blush = 1;
      fling = g * 0.45;
    } else if (m === "pat") {
      p.headRot = Math.sin(this.moodT * 6) * 0.08;
      p.headY = 4 + Math.sin(this.moodT * 6) * 3;
      p.eye = 0.92;
      p.eyeKind = "happy";
      p.blush = 0.9;
      p.mouth = "mb";
      p.mouthSy = 0.7;
    } else if (m === "surprise") {
      var hop = Math.sin(Math.min(1, this.moodT / 0.35) * Math.PI);
      p.jump = hop * -28;
      p.headRot = -0.12;
      p.mouth = "surprise";
      p.squashY = 1.04;
      p.sway = 0;
    } else if (m === "yawn") {
      var open = Math.sin(Math.min(1, u) * Math.PI);
      p.eye = 0.35 + open * 0.65;
      p.eyeKind = "sleepy";
      p.mouth = "oh";
      p.mouthSx = 0.55 + open * 0.35;
      p.mouthSy = 0.4 + open * 0.7;
      p.headRot = 0.16 * open;
      p.headY = 6 * open;
      p.sway *= 0.3;
    } else if (m === "dance") {
      p.cheer = true;
      var beat = this.moodT * 6.2;
      p.jump = Math.abs(Math.sin(beat)) * -22;
      p.sway = Math.sin(beat) * 0.09;
      p.headRot = Math.sin(beat * 0.5) * 0.08;
      p.mouth = "ah";
      p.mouthSx = 0.9;
      p.mouthSy = 0.8;
      p.blush = 0.7;
      p.eye = (Math.sin(beat) > 0.65) ? 0.7 : 0;
      p.eyeKind = "happy";
      fling = Math.sin(beat) * 0.55;
      p.squashX = 1 + Math.abs(Math.sin(beat)) * 0.03;
    } else if (m === "chop") {
      p.sway = Math.sin(this.moodT * 16) * 0.09;
      p.headRot = 0.12;
      p.bob = Math.abs(Math.sin(this.moodT * 16)) * -8;
      p.mouth = "ee";
      p.mouthSy = 0.7;
    } else if (m === "stir" || m === "whisk") {
      var sp = m === "whisk" ? 22 : 8;
      p.sway = Math.sin(this.moodT * sp) * 0.07;
      p.headRot = Math.cos(this.moodT * sp) * 0.1;
      p.bob = Math.sin(this.moodT * sp * 2) * -5;
      p.mouth = "oh";
      p.mouthSx = 0.5;
      p.mouthSy = 0.45;
      p.blush = 0.45;
    } else if (m === "crack") {
      p.headRot = this.moodT < 0.45 ? -0.12 : 0.14;
      p.jump = this.moodT < 0.45 ? -10 : 0;
      p.mouth = "oh";
      p.mouthSx = 0.4;
      p.mouthSy = 0.55;
    } else if (m === "bake") {
      p.cheer = u > 0.45;
      p.jump = u > 0.45 ? Math.abs(Math.sin(this.moodT * 10)) * -16 : 0;
      p.mouth = u > 0.45 ? "ah" : "";
      p.blush = u;
    } else if (m === "yum") {
      p.eye = 0.8;
      p.eyeKind = "happy";
      p.mouth = "ah";
      p.mouthSy = 0.55;
      p.blush = 1;
      p.headRot = Math.sin(this.moodT * 5) * 0.06;
    } else if (m === "yuck") {
      p.eye = 0.55;
      p.eyeKind = "happy";
      p.mouth = "yuck";
      p.headRot = Math.sin(this.moodT * 22) * 0.08;
      p.squashX = 0.96;
    }

    if (!p.mouth && this.viseme && (m === "idle" || m === "talk" || m === "walk")) {
      p.mouth = this.viseme;
    }

    if (!p.eye) {
      if (this.blinkHold > 0) {
        this.blinkHold -= dt;
        p.eye = 1;
        p.eyeKind = "blink";
      } else if (t > this.nextBlink) {
        this.blinkHold = 0.12;
        this.nextBlink = t + 2.4 + Math.random() * 3.2;
        p.eye = 1;
      }
    }

    var targetL = -(p.sway + p.headRot) * 1.15 + fling;
    var targetR = -(p.sway + p.headRot) * 1.05 - fling * 0.8;
    spring(this.bL, targetL, 26, 3.2, dt);
    spring(this.bR, targetR, 24, 3.2, dt);
    p.braidL = this.bL.a;
    p.braidR = this.bR.a;
  };

  function drawPart(ctx, images, meta, name) {
    var part = meta.parts[name];
    var img = images[name];
    if (!part || !img) return;
    ctx.drawImage(img, part.x, part.y, part.w, part.h);
  }

  function bone(ctx, anchor, rot, fn) {
    ctx.save();
    ctx.translate(anchor[0], anchor[1]);
    ctx.rotate(rot);
    ctx.translate(-anchor[0], -anchor[1]);
    fn();
    ctx.restore();
  }

  function coverEye(ctx, x, y, rx, ry, tilt, amount) {
    if (amount < 0.04) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.ellipse(0, 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();
    var top = -ry;
    var h = ry * 2 * Math.min(1, amount);
    var g = ctx.createLinearGradient(0, top, 0, top + h);
    g.addColorStop(0, "#f6d0b8");
    g.addColorStop(0.7, "#f0c0a4");
    g.addColorStop(1, "#e7b294");
    ctx.fillStyle = g;
    ctx.fillRect(-rx - 2, top - 1, rx * 2 + 4, h + 2);
    ctx.beginPath();
    ctx.strokeStyle = "#3a271f";
    ctx.lineWidth = Math.max(1.6, rx * 0.11);
    ctx.lineCap = "round";
    var ly = top + h - ry * 0.08;
    ctx.moveTo(-rx * 0.92, ly);
    ctx.quadraticCurveTo(0, ly + ry * 0.35, rx * 0.92, ly);
    ctx.stroke();
    ctx.restore();
  }

  Kathleen.prototype.draw = function () {
    if (!this.meta) return;
    var ctx = this.ctx;
    var meta = this.meta;
    var p = this.pose;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    var s = this.pixelH / meta.h;
    ctx.translate(this.footX, this.footY + p.jump);
    ctx.scale(s, s);
    ctx.translate(-224, -meta.h);

    ctx.save();
    ctx.translate(224, 742);
    ctx.scale(1.15 - Math.min(0.25, Math.abs(p.jump) * 0.008), 1);
    ctx.fillStyle = "rgba(120, 50, 70, 0.20)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 100, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.translate(0, p.bob);
    ctx.translate(224, 700);
    ctx.scale(p.squashX, p.squashY * p.breath);
    ctx.translate(-224, -700);

    var self = this;
    bone(ctx, [224, 520], p.sway, function () {
      if (p.cheer) {
        drawPart(ctx, self.images, meta, "bodyCheer");
      } else {
        drawPart(ctx, self.images, meta, "body");
        bone(ctx, meta.parts.legL.anchor, p.legL, function () {
          drawPart(ctx, self.images, meta, "legL");
        });
        bone(ctx, meta.parts.legR.anchor, p.legR, function () {
          drawPart(ctx, self.images, meta, "legR");
        });
      }
      bone(ctx, meta.parts.head.anchor, p.headRot, function () {
        ctx.translate(0, p.headY);
        drawPart(ctx, self.images, meta, "head");
        if (p.blush > 0.05) {
          ctx.save();
          ctx.globalAlpha = p.blush * 0.9;
          drawPart(ctx, self.images, meta, "blush");
          ctx.restore();
        }
        coverEye(ctx, 188, 138, 12, 8, 0.14, p.eye);
        coverEye(ctx, 237, 120, 11, 7, -0.16, p.eye);
        if (p.mouth) drawMouth(ctx, self.images, meta, p);
        bone(ctx, meta.parts.braidL.anchor, p.braidL, function () {
          drawPart(ctx, self.images, meta, "braidL");
        });
        bone(ctx, meta.parts.braidR.anchor, p.braidR, function () {
          drawPart(ctx, self.images, meta, "braidR");
        });
      });
    });
  };

  function drawMouth(ctx, images, meta, pose) {
    var key = {
      ah: "mouthAh", oh: "mouthOh", ee: "mouthEe", mb: "mouthMb",
      yuck: "mouthYuck", surprise: "mouthSurprise"
    }[pose.mouth] || "mouthAh";
    var part = meta.parts[key];
    if (!part || !images[key]) return;
    var ax = part.anchor[0];
    var ay = part.anchor[1];
    ctx.save();
    ctx.translate(ax, ay);
    ctx.scale(pose.mouthSx, pose.mouthSy);
    ctx.translate(-ax, -ay);
    ctx.drawImage(images[key], part.x, part.y, part.w, part.h);
    ctx.restore();
  }

  Kathleen.prototype.frame = function (now) {
    var dt = this._last ? Math.min(0.034, (now - this._last) / 1000) : 0.016;
    this._last = now;
    this.update(dt);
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
