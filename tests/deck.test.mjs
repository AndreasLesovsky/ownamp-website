// CoverDeck has to move as in the app. These are the rules of the app's own tests
// (CoverFlowPhysicsTest.kt, CoverFlowGeometryTest.kt).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeckGeometry, looks } from '../src/scripts/deck/geometry.js';
import { DeckMotion, inertiaTimeConstant, targetIndex } from '../src/scripts/deck/physics.js';

const { friction } = looks.nano;
const near = (actual, expected, tolerance) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('a release without speed snaps to the nearest album', () => {
  assert.equal(targetIndex(4.4, 0, 100, friction), 4);
  assert.equal(targetIndex(4.6, 0, 100, friction), 5);
  assert.equal(targetIndex(4.6, 0.5, 100, friction), 5);
});

test('a short flick moves a few albums, a fast one many, both ways the same', () => {
  const short = targetIndex(10, 3.2, 1000, friction) - 10;
  assert.ok(short >= 1 && short <= 3);
  assert.ok(targetIndex(10, 40, 1000, friction) - 10 >= 15);
  assert.equal(10 - targetIndex(10, -3.2, 1000, friction), short);
});

test('a deliberate flick reaches at least the neighbour', () => {
  assert.equal(targetIndex(4, 1, 100, friction), 5);
  assert.equal(targetIndex(4, -1, 100, friction), 3);
  assert.equal(targetIndex(3.9999, 1, 100, friction), 5);
  assert.equal(targetIndex(4.3, -1, 100, friction), 4);
});

test('the target always lies within the list', () => {
  assert.equal(targetIndex(998, 100, 1000, friction), 999);
  assert.equal(targetIndex(1, -100, 1000, friction), 0);
  assert.equal(targetIndex(0, 50, 1, friction), 0);
  assert.equal(targetIndex(3, 50, 0, friction), 0);
});

test('with reduced motion a flick moves exactly one album, at once', () => {
  assert.equal(targetIndex(10, 80, 1000, friction, true), 11);
  const motion = new DeckMotion(16, looks.nano, { index: 6, reduced: true });
  motion.release(30);
  assert.equal(motion.position, 7);
  assert.equal(motion.moving, false);
});

test('inertia is aimed at the target; the spring takes over short ways', () => {
  assert.equal(inertiaTimeConstant(10, 0.5, 11), null);
  near(inertiaTimeConstant(10, 30, 25), 0.5, 1e-9);
});

test('every look comes to rest exactly on an album, at any frame rate', () => {
  for (const look of Object.values(looks)) {
    for (const rate of [30, 60, 120]) {
      const motion = new DeckMotion(16, look, { index: 3 });
      motion.release(14);
      const { target } = motion;
      let frames = 0;
      while (motion.step(1 / rate)) assert.ok(++frames < rate * 8, 'still moving after eight seconds');
      assert.equal(motion.position, target);
    }
  }
});

test('the centred cover faces the visitor, its neighbours turn by the angle of the look', () => {
  for (const look of Object.values(looks)) {
    const geometry = new DeckGeometry(look);
    assert.equal(geometry.x(0), 0);
    near(geometry.turn(0), 0, 1e-12);
    assert.equal(geometry.scale(0), 1);
    near(geometry.turn(1), (-look.angle * Math.PI) / 180, 1e-9);
    near(geometry.x(2) - geometry.x(1), look.spacing, 1e-9);
    near(geometry.x(-1.5), -geometry.x(1.5), 1e-9);
    assert.ok(geometry.centerGap >= look.centerGap);
    near(geometry.scale(2), look.scale - look.falloff, 1e-9);
  }
});

test('the cases on the stage never cut into each other', () => {
  // Seen from above every case is a rectangle; two of them are apart if an edge of one separates them.
  const outline = (geometry, distance) => {
    const x = geometry.x(distance);
    const turn = geometry.turn(distance) - Math.atan2(x, 7) * Math.min(Math.abs(distance), 1);
    const size = geometry.scale(distance);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const [u, v] = [(a * size) / 2, (b * size * 0.075) / 2];
      return [x + u * Math.cos(turn) + v * Math.sin(turn), v * Math.cos(turn) - u * Math.sin(turn)];
    });
  };
  const distanceBetween = (one, other) => Math.max(...[one, other].flatMap((shape) => shape.map(([x, y], i) => {
    const [nextX, nextY] = shape[(i + 1) % 4];
    const length = Math.hypot(nextX - x, nextY - y);
    const along = (points) => points.map(([px, py]) => (px * (nextY - y) - py * (nextX - x)) / length);
    const [a, b] = [along(one), along(other)];
    return Math.max(Math.min(...a) - Math.max(...b), Math.min(...b) - Math.max(...a));
  })));
  for (const [name, look] of Object.entries(looks)) {
    const geometry = new DeckGeometry(look, { gap: 0.075, depth: 0.075 });
    for (let position = 0; position <= 1; position += 0.02) {
      for (let i = -5; i < 6; i++) {
        const apart = distanceBetween(outline(geometry, i - position), outline(geometry, i + 1 - position));
        assert.ok(apart > 0.05, `${name}: ${apart.toFixed(3)} between ${i} and ${i + 1} at ${position.toFixed(2)}`);
      }
    }
  }
});
