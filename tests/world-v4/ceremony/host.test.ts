import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCeremonyTimeline, daysUntilTownOpening, openingBoardText, originalCeremonyLabelSpecs,
} from '../../../src/client/engine/world/ceremony/host';

const beijing = (year: number, month: number, day: number, hour = 0, minute = 0, second = 0) =>
  Date.UTC(year, month - 1, day, hour - 8, minute, second);

test('opening board follows Beijing calendar boundaries and preserves original wording', () => {
  assert.equal(daysUntilTownOpening(beijing(2026, 12, 30, 23, 59, 59)), 1);
  assert.equal(daysUntilTownOpening(beijing(2026, 12, 31)), 0);
  assert.equal(daysUntilTownOpening(beijing(2027, 1, 1)), -1);
  assert.deepEqual([1, 0, -1].map(openingBoardText), ['还有 1 天', '今日开镇', '雪镇纪念']);
});

test('restores the original four two-sided couplet pairs and tower board transforms', () => {
  const specs = originalCeremonyLabelSpecs();
  assert.equal(specs.length, 9);
  assert.equal(specs.filter(s => s.source !== 'board').length, 8);
  assert.equal(specs.filter(s => s.source === 'east').length, 4);
  assert.equal(specs.filter(s => s.source === 'west').length, 4);
  const board = specs.find(s => s.source === 'board')!;
  assert.equal(board.plot.id, 'clocktower');
  assert.deepEqual(board.offset, [0, 7.42, 6.858]);
  assert.deepEqual([board.width, board.height], [4.10, 1.33]);
  assert.deepEqual(specs.filter(s => s.plot.id === 'lantern-workshop').map(s => s.offset), [
    [-7.56, 2.55, -2.12], [-7.56, 2.55, 2.12],
  ]);
});

test('two independent clients share the Beijing epoch, dedupe reconnects and skip hidden cues', () => {
  const left: string[] = [], right: string[] = [];
  const a = createCeremonyTimeline(c => left.push(`${c.type}:${c.at}`));
  const b = createCeremonyTimeline(c => right.push(`${c.type}:${c.at}`));
  const t0 = beijing(2026, 12, 31, 23, 59, 49);
  for (const t of [t0, t0 + 1000, t0 + 2000, t0 + 11_000, t0 + 16_000, t0 + 31_000]) {
    a.advance(t, true); b.advance(t, true);
  }
  assert.deepEqual(left, right);
  assert.equal(left.filter(x => x.startsWith('countdown-tick:')).length, 10);
  assert.equal(left.filter(x => x.startsWith('new-year:')).length, 1);
  assert.equal(left.filter(x => x.startsWith('fireworks-main:')).length, 1);
  a.advance(t0 + 32_000, false); // background/other domain consumes the timeline without effects
  a.advance(t0 + 33_000, true);  // resume cannot replay missed cues
  assert.equal(left.filter(x => x.startsWith('fireworks-main:')).length, 1);
  const lateJoin: string[] = [];
  const late = createCeremonyTimeline(c => lateJoin.push(c.type));
  late.advance(t0 + 42_000, true);
  assert.deepEqual(lateJoin, []);
  assert.equal(late.state()?.phase, 'afterglow');
});

test('the authoritative ceremony state uses UTC+8 regardless of host timezone', () => {
  const timeline = createCeremonyTimeline();
  const epoch = beijing(2026, 12, 31, 20);
  assert.equal(timeline.advance(epoch, false).phase, 'mailbox');
  assert.equal(timeline.advance(beijing(2027, 1, 1, 0), false).phase, 'climax');
  assert.equal(timeline.advance(beijing(2027, 1, 1, 1), false).phase, 'ordinary');
});
