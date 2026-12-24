// 人の手の動き：お盆の料理を相手に渡す、お膳の料理を台に置く、台のふちを持ち上げて返す。
(function (Gaeshi) {
  'use strict';
  const { rules } = Gaeshi;
  const { distanceToBox } = Gaeshi.layout;

  const RAISE = { by: 48, time: 130 }; // 持った料理が指でかくれないように、奥へずらす距離（unit）と時間
  const HELD = 0.2; // 持っている料理の高さ
  const SNAP = 0.09; // 重なっていても、このくらい近くに置ける場所があれば寄せる
  const PULL = 0.42; // 台をここまで（半径に対する比）はじくと返る
  const GRIP = { near: 0.7, far: 1.32, half: 0.72 }; // ふちの、つかめる範囲（中心からの距離と、角度の半分）
  const FLICK = 700; // これより速く相手の方へはじいたら、届かなくても渡したことにする（px/秒）

  function createMoves({ hands, stage, trays, hud, sounds, clock, getLayout }) {
    const { toScreen } = globalThis.Chabudai.seats;

    /** 持った料理が指についてくるようにする。show(位置) は、動くたびに呼ばれる */
    function carrier(item, person, touch, show) {
      const { people, unit } = getLayout();
      const start = clock.now;
      const lifted = () => Math.min(1, (clock.now - start) / RAISE.time);
      let finger = null;
      const update = () => show(toScreen({ ...finger, angle: people[person].angle }, 0, touch ? -RAISE.by * unit * lifted() : 0));
      const { scale } = item;
      const stop = clock.onFrame(() => {
        const k = lifted();
        item.z = HELD * k;
        item.scale = scale + (1 - scale) * k;
        update();
        if (k === 1) stop();
      });
      return {
        stop,
        follow(x, y) {
          finger = { x, y };
          update();
        },
      };
    }

    // onFail は、とどかない所ではなして、料理が元に戻ったときに呼ばれる

    /** お盆から1品えらんで、相手のお膳に運ぶのを待つ。答えは { index, item } */
    function gift(me, onFail) {
      const rival = rules.other(me);
      const inside = (x, y) => distanceToBox(getLayout().people[rival].block, x, y) < 34 * getLayout().unit;
      return hands.ask((x, y, touch) => {
        const index = trays.giftAt(x, y);
        if (index === null) return null;
        const item = trays.take(index);
        const carry = carrier(item, me, touch, (at) => {
          Object.assign(item, at);
          hud.setReady(rival, inside(at.x, at.y));
        });
        const finish = () => {
          carry.stop();
          hud.setReady(rival, false);
        };
        const back = () => {
          finish();
          sounds.back();
          trays.putBack(index, item);
          onFail();
        };
        stage.setGuide(null);
        sounds.pick(item.kind);
        carry.follow(x, y);
        return {
          move: carry.follow,
          end(px, py, speed) {
            carry.follow(px, py);
            const thrown = Math.hypot(speed.x, speed.y) > FLICK && inside(item.x + speed.x * 0.16, item.y + speed.y * 0.16);
            if (!thrown && !inside(item.x, item.y) && !inside(px, py)) {
              back();
              return undefined;
            }
            finish();
            return { index, item };
          },
          cancel: back,
        };
      });
    }

    /** お膳の料理を台に置くか、台を返すのを待つ。答えは { item, spot } か { flip: true } */
    function serve(me, table, onFail) {
      return hands.ask((x, y, touch) => {
        if (trays.isHandAt(x, y)) return holdDish(me, table, onFail, x, y, touch);
        return gripAt(me, x, y) ? holdTable(me, x, y) : null;
      });
    }

    function holdDish(me, table, onFail, x, y, touch) {
      const item = trays.hand;
      let spot = null;
      // いまの場所に置いたらどうなるかを、台の傾きと数字で見せる
      const carry = carrier(item, me, touch, (at) => {
        const { x: tx, y: ty } = stage.toTable(at.x, at.y);
        const over = Math.hypot(tx, ty) < rules.reach(item.kind) + SNAP;
        spot = over ? rules.nearestSpot(table, item.kind, tx, ty, SNAP) : null;
        Object.assign(item, spot ? stage.screenOf(spot.x, spot.y) : at);
        stage.setPreview(spot && { kind: item.kind, ...spot });
        hud.showRisk(over ? { person: me, item, risk: spot && rules.riskAt(table, item.kind, spot.x, spot.y) } : null);
      });
      const back = () => {
        carry.stop();
        stage.setPreview(null);
        hud.showRisk(null);
        sounds.back();
        trays.receive(me, item, 220);
        onFail();
      };
      stage.setGuide(null);
      sounds.pick(item.kind);
      carry.follow(x, y);
      return {
        move: carry.follow,
        end(px, py) {
          carry.follow(px, py);
          if (!spot) {
            back();
            return undefined;
          }
          carry.stop();
          return { item, spot };
        },
        cancel: back,
      };
    }

    /** その人の側の、台のふちに触れたか */
    function gripAt(me, x, y) {
      const { table, people } = getLayout();
      const [dx, dy] = [x - table.x, y - table.y];
      const back = toScreen({ x: 0, y: 0, angle: people[me].angle }, 0, 1);
      const far = Math.hypot(dx, dy);
      return far > GRIP.near * table.r && far < GRIP.far * table.r && (dx * back.x + dy * back.y) / far > Math.cos(GRIP.half);
    }

    function holdTable(me, x0, y0) {
      const { table, people } = getLayout();
      const away = toScreen({ x: 0, y: 0, angle: people[me].angle }, 0, -1); // その人から見て奥
      let pull = 0;
      const move = (x, y) => {
        pull = Math.max(0, ((x - x0) * away.x + (y - y0) * away.y) / (table.r * PULL));
        stage.setHold(away.x, away.y, 0.06 + 0.4 * Math.min(1.15, pull));
        hud.pullGrip(me, Math.min(1, pull));
        sounds.creak(pull);
      };
      const back = () => {
        stage.letGo();
        hud.pullGrip(me, null);
      };
      stage.setGuide(null);
      move(x0, y0);
      return {
        move,
        end(x, y, speed) {
          move(x, y);
          const thrown = (speed.x * away.x + speed.y * away.y) / table.r; // 1秒に、半径いくつ分か
          if (pull >= 1 || (pull > 0.3 && thrown > 2.2)) return { flip: true };
          back();
          return undefined;
        },
        cancel: back,
      };
    }

    return { gift, serve };
  }

  Gaeshi.createMoves = createMoves;
})(globalThis.ChabudaiGaeshi = globalThis.ChabudaiGaeshi || {});
