import type {SkyDreamResident} from '../shared/sky-dream-residents.js';
/** Candidate dialogue, pending Muse/Solar editorial review.
 * Based on 设计-天空之城梦境章-2026-11-22, not a change to the canonical cast,
 * original two-key mechanism, or the final handoff sentence. */
export const skyDreamCandidateLines:Readonly<Record<SkyDreamResident,readonly string[]>>={
 陈星垣:['我在这儿看了一辈子星星，等的那个信号，却在我身后才到。','替我到观测台上看看吧。那片天，应该还和从前一样。'],
 罗望舒:['那封电文还在抽屉里。写完了，却没来得及发出去。','要是你走到星台，就替我看看信号最后去的地方。'],
 沈望云:['山顶的哨声传来，我总以为是有人来接我们。','后来一直没有等到。你去巨树下看看吧，山那头的风也会吹到这里。'],
};
export const skyDreamCandidateHandoff=['我们当年没能把电话接起来。','上去把电话接起来。'] as const;
