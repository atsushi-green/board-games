// ちゃぶ台がひっくり返って、料理が飛びちる動き。絵には触らず、位置と向きだけを計算する。
// 座標は space.js と同じ（ちゃぶ台の半径＝1、z は上が正）。
(function (Gaeshi) {
  'use strict';
  const { DISHES } = Gaeshi.config;
  const { FLOOR, lean, apply } = Gaeshi.space;
  const { heightOf, bitsOf } = Gaeshi.dishes;

  const GRAVITY = 8.2;
  const TURN = 0.92; // 台がひっくり返るまでの時間（秒）
  const OVER = 2.3; // 全部が落ち着くまで（秒）
  const SLOW = { from: 0.2, to: 0.56, speed: 0.4 }; // 料理が画面いっぱいに舞うところは、ゆっくり見せる

  const smooth = (k) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };

  /**
   * dishes … のっている料理 [{ kind, x, y, turn }]
   * dir    … 台が倒れていく向き（長さ1）。angle … はじめの傾き
   * onHit(what, n) … 何かが畳に落ちるたびに呼ばれる。what は 'table' か料理の名前、n は何個目か
   */
  function createTumble({ dishes, dir, angle, random, onHit = () => {} }) {
    const heading = Math.atan2(dir.y, dir.x);
    let time = 0;
    let hits = 0;
    let slammed = false;

    /** 時刻 t の台の姿 */
    function tableAt(t) {
      const k = Math.min(1, t / TURN);
      const after = Math.max(0, t - TURN);
      const tilt = angle + (Math.PI - angle) * k ** 1.5 - 0.12 * Math.exp(-7 * after) * Math.abs(Math.sin(15 * after));
      const lift = Math.sin(tilt) * 0.98 * smooth(k / 0.4); // 立ちあがった台の下のふちが、畳にめりこまないように
      const along = 0.3 * (Math.cos(angle) - Math.cos(tilt));
      return {
        turn: lean(dir.x, dir.y, tilt), tilt,
        x: dir.x * along, y: dir.y * along, z: (FLOOR + 0.07) * k * k + lift,
      };
    }

    const table = tableAt(0);
    const bits = [];
    const pieces = dishes.map(({ kind, x, y, turn }) => ({
      kind, home: { x, y }, x, y, z: 0, vx: 0, vy: 0, vz: 0,
      heading, sway: (random() - 0.5) * 3.2, tilt: angle, spinRate: 0, turn, twist: (random() - 0.5) * 5,
      // 台がどこまで傾いたら宙に浮くか。高く上がる側ほど先に飛ぶ
      release: angle + 0.12 + random() * 0.3 + 0.14 * (x * dir.x + y * dir.y),
      flying: false, bounces: 0, resting: false,
    }));

    function follow(piece) {
      const [x, y, z] = apply(table.turn, piece.home.x, piece.home.y);
      Object.assign(piece, { x: table.x + x, y: table.y + y, z: table.z + z, tilt: table.tilt });
    }

    function launch(piece) {
      const step = 0.02;
      const next = tableAt(time + step);
      const [x, y, z] = apply(next.turn, piece.home.x, piece.home.y);
      const push = 0.4 + random() * 0.75;
      const side = (random() - 0.5) * 1.5;
      piece.flying = true;
      piece.vx = ((next.x + x - piece.x) / step) * 0.5 + dir.x * push - dir.y * side;
      piece.vy = ((next.y + y - piece.y) / step) * 0.5 + dir.y * push + dir.x * side;
      piece.vz = Math.min(2.4, ((next.z + z - piece.z) / step) * 0.42) + 1.1 + random() * 1.2;
      piece.spinRate = 4.5 + random() * 6;
      spill(piece, 6, 1.1);
    }

    /** 中身を飛びちらせる */
    function spill(piece, count, power) {
      const colors = bitsOf(piece.kind);
      const { size } = DISHES[piece.kind];
      for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2;
        const speed = (0.3 + random() * 0.9) * power;
        bits.push({
          x: piece.x + Math.cos(a) * size * 0.5, y: piece.y + Math.sin(a) * size * 0.5, z: piece.z + 0.04,
          vx: piece.vx * 0.7 + Math.cos(a) * speed, vy: piece.vy * 0.7 + Math.sin(a) * speed, vz: Math.max(0, piece.vz) * 0.6 + 0.5 + random() * 1.5 * power,
          color: colors[Math.floor(random() * colors.length)], r: 0.012 + random() * 0.02, turn: a, resting: false,
        });
      }
    }

    /** その場所の床の高さ。裏返った台の上に落ちたものは、台の裏にのる */
    function ground(piece) {
      const onBack = slammed && !isBehind(piece) && Math.hypot(piece.x - table.x, piece.y - table.y) < 1;
      return FLOOR + (onBack ? 0.13 : 0);
    }

    function movePiece(piece, dt) {
      if (!piece.flying) {
        follow(piece);
        if (table.tilt >= piece.release) launch(piece);
        return;
      }
      const goal = Math.round(piece.tilt / Math.PI) * Math.PI; // 表か裏か、近い方で落ち着く
      const upsideDown = Math.abs(goal / Math.PI) % 2 === 1;
      if (piece.resting) {
        const k = 1 - Math.exp(-13 * dt);
        piece.tilt += (goal - piece.tilt) * k;
        piece.z += (ground(piece) + (upsideDown ? heightOf(piece.kind) : 0) - piece.z) * k;
        piece.vx *= 1 - k * 0.7;
        piece.vy *= 1 - k * 0.7;
      } else {
        piece.vz -= GRAVITY * dt;
        piece.z += piece.vz * dt;
        piece.tilt += piece.spinRate * dt;
        piece.turn += piece.twist * dt;
        piece.heading += piece.sway * dt;
      }
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      const floor = ground(piece) + Math.abs(Math.sin(piece.tilt)) * DISHES[piece.kind].size * 0.8;
      if (piece.resting || piece.z > floor || piece.vz > 0) return;
      piece.z = floor;
      piece.bounces += 1;
      if (piece.bounces === 1) {
        onHit(piece.kind, hits);
        hits += 1;
        spill(piece, 7, 0.75);
      }
      piece.vz *= -0.3;
      piece.vx *= 0.5;
      piece.vy *= 0.5;
      piece.spinRate *= 0.35;
      if (piece.bounces >= 2) piece.resting = true;
    }

    function moveBit(bit, dt) {
      if (bit.resting) return;
      bit.vz -= GRAVITY * dt;
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      bit.z += bit.vz * dt;
      if (bit.z > FLOOR) return;
      bit.z = FLOOR;
      bit.resting = true;
    }

    /**
     * 裏返った台の下じきになって、カメラから見えないか。台の表が見えている間は、いつも見えることにする。
     * のっている料理はちょうど面の上にあるうえ、起きあがる台が料理を追いこすので、位置だけで決めると消えてしまう。
     */
    function isBehind({ x, y, z }) {
      const [nx, ny, nz] = [table.turn[2], table.turn[5], table.turn[8]];
      const above = (x - table.x) * nx + (y - table.y) * ny + (z - table.z) * nz; // 面からの高さ。表の側が正
      return nz < 0 && above > 0;
    }

    return {
      table,
      pieces,
      bits,
      isBehind,
      poseOf: ({ heading: to, tilt, x, y, z }) => ({ turn: lean(Math.cos(to), Math.sin(to), tilt), x, y, z }),
      get slammed() { return slammed; },
      get done() { return time >= OVER; },
      step(seconds) {
        const dt = seconds * (time > SLOW.from && time < SLOW.to ? SLOW.speed : 1);
        time += dt;
        Object.assign(table, tableAt(time));
        if (!slammed && time >= TURN) {
          slammed = true;
          onHit('table', hits);
        }
        for (const piece of pieces) movePiece(piece, dt);
        for (const bit of bits) moveBit(bit, dt);
      },
    };
  }

  Gaeshi.createTumble = createTumble;
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
