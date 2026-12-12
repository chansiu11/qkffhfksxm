/* Valorant-style crosshair profile import for the web game.
 * This parser intentionally accepts the game's share-code syntax as a visual
 * configuration; it never modifies aim or hit detection. */
(function (global, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (global) global.CrosshairProfiles = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const DEFAULT = '0;P;c;5;o;1;0t;1;0l;4;0o;2;0a;1;0f;0;1b;0';
  const PALETTE = ['#ffffff','#00ff00','#c8ff00','#dfff00','#ffff00','#00ffff','#ff00ff','#ff0000'];
  const num = (v, fallback, min, max) => {
    const x = Number(v);
    return v == null || v === '' || !Number.isFinite(x) ? fallback : Math.min(max, Math.max(min, x));
  };
  const flag = (v, def) => v == null ? def : !(v === '0' || v === 'false');
  function readSections(code) {
    if(typeof code==='string'&&code.trim()==='0')return Object.fromEntries(['root','P','A','S'].map(key=>[key,Object.create(null)]));
    if (typeof code !== 'string' || code.length > 4096 || !/^\s*0\s*;/.test(code))
      throw new Error('발로란트 조준점 코드(0;P;...)를 입력하세요.');
    const parts = code.trim().split(';');
    if (parts.length < 2 || parts.length > 350) throw new Error('유효한 조준점 코드가 아닙니다.');
    const sections = Object.fromEntries(["root","P","A","S"].map(key=>[key,Object.create(null)]));
    let section = 'root';
    for (let i = 1; i < parts.length; ++i) {
      const key = parts[i].trim();
      if (!key) continue;
      if (key === 'P' || key === 'A' || key === 'S') { section = key; continue; }
      // Riot's profile values are semicolon-separated key/value pairs, including
      // optional toggles added by recent patches. Keep unknown keys harmless.
      if (i+1 < parts.length && parts[i+1] !== 'P' && parts[i+1] !== 'A' && parts[i+1] !== 'S')
        sections[section][key] = parts[++i].trim();
    }
    if(!parts.some(part=>['P','A','S'].includes(part.trim())) && !Object.keys(sections.root).length)throw new Error('유효한 조준점 코드가 아닙니다.');
    return sections;
  }
  function updateCode(code, section, changes) {
    const sections=readSections(code);
    Object.assign(sections[section],changes);
    return ['0',...Object.entries(sections).flatMap(([name,fields])=>{
      const pairs=Object.entries(fields).flat();
      return name==='root'||!pairs.length ? pairs : [name,...pairs];
    })].join(';');
  }
  function parse(code) {
    const sections=readSections(code);
    const colorFor=(cfg,key='u')=>{
      const paletteNumber = Math.round(num(cfg.c, 0, 0, 8));
      let color = PALETTE[paletteNumber] || '#ffffff';
      if (paletteNumber === 8 && /^[a-f0-9]{6}([a-f0-9]{2})?$/i.test((cfg[key] || '').replace(/^#/,'')))
        color = '#' + cfg[key].replace(/^#/,'').slice(0,6);
      return color;
    };
    const make=v=>{
      const cfg=v;
      function lines(prefix) {
        const g = prefix;
        return {
          shown: flag(cfg[g+'b'], true),
          length: num(cfg[g+'l'], prefix === '0' ? 6 : 2, 0, 30),
          thickness: num(cfg[g+'t'], 2, 0, 12),
          offset: num(cfg[g+'o'], prefix === '0' ? 3 : 10, 0, 40),
          alpha: num(cfg[g+'a'], prefix==='0'?.8:.35, 0, 1),
          moveError: flag(cfg[g+'m'], prefix==='1'),
          fireError: flag(cfg[g+'f'], true),
          moveMultiplier: num(cfg[g+'s'], 1, 0, 5),
          fireMultiplier: num(cfg[g+'e'], 1, 0, 5),
          independentAxis: flag(cfg[g+'g'], false),
          verticalLength: num(cfg[g+'v'], num(cfg[g+'l'], prefix === '0' ? 6 : 2, 0, 30), 0, 30)
        };
      }
      return {
        color:colorFor(cfg),
        fadeTop:flag(cfg.f,true),
        overrideFiringOffset:flag(cfg.m,false),
        outline: flag(cfg.h, true) ? num(cfg.o, .5, 0, 1) : 0,
        outlineThickness: num(cfg.t, 1, 0, 6),
        dot: flag(cfg.d, false),
        dotSize: num(cfg.z, 2, 1, 16),
        dotAlpha: num(cfg.a, 1, 0, 1),
        inner: lines('0'), outer: lines('1')
      };
    };
    return {
      code: code.trim(),
      primary: make(sections.P),
      ads: Object.keys(sections.A).length || !flag(sections.root.p,true) ? make(sections.A) : null,
      sniper:{color:colorFor(sections.S,'t'),shown:flag(sections.S.d,true),size:num(sections.S.s,1,0,4),alpha:num(sections.S.o,.75,0,1)},
      usePrimaryForAds: flag(sections.root.p, true)
    };
  }
  function render(container, profile, options = {}) {
    if (!container || !profile) return;
    const settings = options.ads && profile.ads && !profile.usePrimaryForAds ? profile.ads : profile.primary;
    container.replaceChildren();
    container.style.width = '0px';
    container.style.height = '0px';
    container.style.position = 'relative';
    container.style.flexShrink = '0';
    container.style.overflow = 'visible';
    const outline=settings.outlineThickness;
    function paint(el, alpha) {
      el.style.backgroundColor = settings.color;
      el.style.opacity = String(alpha);
      if (outline && settings.outline) el.style.boxShadow = `0 0 0 ${outline}px rgba(0,0,0,${settings.outline})`;
      el.style.position = 'absolute';
      el.style.pointerEvents = 'none';
      return el;
    }
    if (settings.dot && settings.dotAlpha > 0) {
      const dot = paint(container.ownerDocument.createElement('span'), settings.dotAlpha);
      const n = settings.dotSize;
      dot.style.left = -(n/2)+'px';dot.style.top = -(n/2)+'px';
      dot.style.width = n+'px';dot.style.height = n+'px';
      container.appendChild(dot);
    }
    for (const [prefix, l] of [['inner',settings.inner], ['outer',settings.outer]]) {
      if (!l.shown || l.alpha <= 0 || l.thickness <= 0) continue;
      for (const direction of ['left','right','top','bottom']) {
        const isHorizontal = direction === 'left' || direction === 'right';
        const length = !isHorizontal && l.independentAxis ? l.verticalLength : l.length;
        if (length <= 0) continue;
        const part = paint(container.ownerDocument.createElement('span'),l.alpha);
        part.dataset.group=prefix;part.dataset.direction=direction;
        part.dataset.baseOffset=String(l.offset);part.dataset.moveErr=String(l.moveError);
        part.dataset.fireErr=String(l.fireError);
        part.dataset.overrideOffset=String(settings.overrideFiringOffset);
        part.dataset.fadeTop=String(settings.fadeTop&&direction==='top');
        part.dataset.alpha=String(l.alpha);
        part.dataset.moveMult=String(l.moveMultiplier);part.dataset.fireMult=String(l.fireMultiplier);
        part.style.width = (isHorizontal ? length : l.thickness) + 'px';
        part.style.height = (isHorizontal ? l.thickness : length) + 'px';
        if (direction==='left') {part.style.right=l.offset+'px';part.style.top=(-l.thickness/2)+'px';}
        if (direction==='right') {part.style.left=l.offset+'px';part.style.top=(-l.thickness/2)+'px';}
        if (direction==='top') {part.style.bottom=l.offset+'px';part.style.left=(-l.thickness/2)+'px';}
        if (direction==='bottom') {part.style.top=l.offset+'px';part.style.left=(-l.thickness/2)+'px';}
        container.appendChild(part);
      }
    }
  }
  function errorOffset(container, movement = 0, firing = 0, fade = 0) {
    if (!container) return;
    for (const line of container.querySelectorAll('[data-direction]')) {
      const base = Number(line.dataset.baseOffset);
      const move = line.dataset.moveErr==='true' ? movement * Number(line.dataset.moveMult) : 0;
      const fire = line.dataset.fireErr==='true' ? firing * Number(line.dataset.fireMult) : 0;
      const gap = line.dataset.overrideOffset==='true' ? Math.max(base,fire) : base+fire;
      const offset = gap+move;
      const side = {left:'right',right:'left',top:'bottom',bottom:'top'}[line.dataset.direction];
      line.style[side]=offset+'px';
      if(line.dataset.fadeTop==='true')line.style.opacity=String(Number(line.dataset.alpha)*(1-fade));
    }
  }
  return {parse, updateCode, render, errorOffset, DEFAULT};
});