export const WORLD=8192;
export const SUN_DIR=[0.2054,0.1564,-0.9661];
export const NEAR=0.05;
export const LINK='https://lab.plyuto.design/sundown-slide'; // the public address
export const SOURCE='https://github.com/plyuto-lgtm/sundown-slide-game';
export const RECORDS=''; // address of the records server; tools/build.mjs sets it, without it every browser keeps its own
/* Chrome, Edge, Opera and the like. CriOS is Safari inside, but nobody in Chrome has to be told about Chrome. */
export const chromium = (n = navigator) => n.userAgentData?.brands?.length ? n.userAgentData.brands.some(b => b.brand === 'Chromium') : /Chrom(e|ium)\/|CriOS\//.test(n.userAgent || '');
/* Safari on a computer: its graphics stop again and again in this game (WebKit 185057290 and its 3 s limit) */
export const safari = (n = navigator) => !chromium(n) && /Version\/[\d.]+.* Safari\//.test(n.userAgent || '');
