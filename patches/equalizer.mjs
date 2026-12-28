export const PROFILE_PATCH_MARKER = "/* PEAR_YTM_PROFILE_PATCHED */";

export const CUSTOM_EQ_PRESETS = [
  {
    id: "airpods4-warm-neutral",
    label: "AirPods 4 · 清透均衡（推荐）",
    preampDb: -3.89,
    filters: [
      { type: "peaking", frequency: 35, Q: 1.1, gain: 1.5 },
      { type: "peaking", frequency: 140, Q: 1.0, gain: -1.8 },
      { type: "peaking", frequency: 300, Q: 1.4, gain: -1.2 },
      { type: "peaking", frequency: 1200, Q: 1.1, gain: -2.4 },
      { type: "peaking", frequency: 4100, Q: 1.05, gain: 5.0 },
      { type: "highshelf", frequency: 11500, Q: 0.7, gain: -1.2 },
    ],
  },
  {
    id: "airpods4-punchy-bass",
    label: "AirPods 4 · 弹性低频（律动）",
    preampDb: -4.02,
    filters: [
      { type: "peaking", frequency: 58, Q: 0.85, gain: 3.0 },
      { type: "peaking", frequency: 160, Q: 1.1, gain: -2.2 },
      { type: "peaking", frequency: 300, Q: 1.4, gain: -1.2 },
      { type: "peaking", frequency: 1200, Q: 1.1, gain: -2.4 },
      { type: "peaking", frequency: 4100, Q: 1.05, gain: 5.0 },
      { type: "highshelf", frequency: 11500, Q: 0.7, gain: -1.2 },
    ],
  },
  {
    id: "airpods4-vocal-clear",
    label: "AirPods 4 · 极致人声（贴耳）",
    preampDb: -4.16,
    filters: [
      { type: "peaking", frequency: 35, Q: 1.1, gain: 1.0 },
      { type: "peaking", frequency: 130, Q: 0.95, gain: -2.5 },
      { type: "peaking", frequency: 300, Q: 1.3, gain: -1.8 },
      { type: "peaking", frequency: 1250, Q: 1.0, gain: -2.8 },
      { type: "peaking", frequency: 3900, Q: 1.05, gain: 6.2 },
      { type: "highshelf", frequency: 11000, Q: 0.7, gain: -1.6 },
    ],
  },
  {
    id: "airpods4-lounge-warm",
    label: "AirPods 4 · 深夜暖柔（耐听）",
    preampDb: -3.3,
    filters: [
      { type: "peaking", frequency: 55, Q: 0.85, gain: 2.2 },
      { type: "peaking", frequency: 180, Q: 1.0, gain: -1.2 },
      { type: "peaking", frequency: 1250, Q: 1.1, gain: -1.8 },
      { type: "peaking", frequency: 4000, Q: 1.1, gain: 3.0 },
      { type: "highshelf", frequency: 10000, Q: 0.7, gain: -2.2 },
    ],
  },
  {
    id: "flat-bypass",
    label: "原声直通（等响度对比）",
    preampDb: -3.0,
    filters: [],
  },
];

export function findEqualizerMainEntry(header) {
  const mainFiles = header?.files?.dist?.files?.main?.files;
  if (!mainFiles) {
    throw new Error("未在 app.asar 中找到 dist/main 目录");
  }
  const match = Object.keys(mainFiles).find((name) =>
    /^equalizer-[A-Za-z0-9_-]+\.js$/.test(name)
  );
  if (!match) {
    throw new Error("未在 dist/main 中找到 equalizer-*.js");
  }
  return `dist/main/${match}`;
}

export function transformMainEqualizerCode(originalCode) {
  const normalized = originalCode.replace(/\r\n/g, "\n");
  const importMatch = normalized.match(
    /^import\s+\{[^}]+\}\s+from\s+["']\.\/utils-[A-Za-z0-9_-]+\.js["'];/
  );
  if (!importMatch) {
    throw new Error("未能定位 equalizer 主进程模块的 utils import（Pear Desktop 版本可能不匹配）");
  }
  const presetMeta = CUSTOM_EQ_PRESETS.map(({ id, label }) => ({ id, label }));
  const defaultPresets = Object.fromEntries(
    CUSTOM_EQ_PRESETS.map(({ id }) => [id, id === "airpods4-warm-neutral"])
  );

  return `${PROFILE_PATCH_MARKER}
${importMatch[0]}
const __eqPresetMeta = ${JSON.stringify(presetMeta)};
const __eqDefaultPresets = ${JSON.stringify(defaultPresets)};
const __eqMenu = async ({ getConfig: getCfg, setConfig: setCfg }) => {
  const cur = (await getCfg()) || {};
  const activeMap = cur.presets || {};
  const hasAny = __eqPresetMeta.some((p) => Boolean(activeMap[p.id]));
  return [{
    label: e("plugins.equalizer.menu.presets.label"),
    type: "submenu",
    submenu: __eqPresetMeta.map((p) => ({
      label: p.label,
      type: "radio",
      checked: hasAny ? Boolean(activeMap[p.id]) : p.id === "flat-bypass",
      async click() {
        const latest = (await getCfg()) || {};
        const nextPresets = Object.fromEntries(__eqPresetMeta.map((x) => [x.id, x.id === p.id]));
        setCfg({ ...latest, filters: [], presets: nextPresets });
      }
    }))
  }];
};
const __eqBase = {
  name: () => e("plugins.equalizer.name"),
  description: () => e("plugins.equalizer.description"),
  restartNeeded: false,
  addedVersion: "3.7.X",
  config: {
    enabled: false,
    filters: [],
    presets: __eqDefaultPresets
  },
  menu: __eqMenu
};
const r = t(__eqBase);
const i = __eqBase;
export { r as default, i as pluginStub };
`;
}

export function transformRendererEqualizerCode(originalCode) {
  const normalized = originalCode.replace(/\r\n/g, "\n");
  const target =
    'KRs=[],qRs=ou({name:()=>W(`plugins.equalizer.name`),description:()=>W(`plugins.equalizer.description`),restartNeeded:!1,addedVersion:`3.7.X`,config:{enabled:!1,filters:[],presets:{"bass-booster":!1}},renderer:{async start({getConfig:e}){let t=await e();document.addEventListener(`peard:audio-can-play`,({detail:{audioSource:e,audioContext:n}})=>{t.filters.concat(WRs.filter(e=>t.presets[e]).map(e=>GRs[e])).forEach(t=>{let r=n.createBiquadFilter();r.type=t.type,r.frequency.value=t.frequency,r.Q.value=t.Q,r.gain.value=t.gain,e.connect(r),r.connect(n.destination),KRs.push(r)})},{once:!0,passive:!0})},stop(){KRs.forEach(e=>e.disconnect()),KRs=[]}}})';
  const idx = normalized.indexOf(target);
  if (idx === -1) {
    throw new Error("未能定位 renderer 中的 equalizer 插件注入点（仅保证支持 Pear Desktop 3.12.1）");
  }
  if (normalized.indexOf(target, idx + 1) !== -1) {
    throw new Error("renderer 中 equalizer 插件注入点不唯一");
  }

  const presetDefsJson = JSON.stringify(
    Object.fromEntries(
      CUSTOM_EQ_PRESETS.map(({ id, label, preampDb, filters }) => [
        id,
        { label, preampDb, filters },
      ])
    )
  );
  const presetOrderJson = JSON.stringify(CUSTOM_EQ_PRESETS.map((p) => p.id));

  // Replace parallel fan-out with proper series Parametric EQ + preamp headroom + limiter + hot switching
  const replacement = [
    `KRs=[],__eqPresetOrder=${presetOrderJson},__eqPresetDefs=${presetDefsJson},`,
    "__eqSrc=null,__eqCtx=null,__eqCfg=null,__eqKey='',__eqOn=false,__eqHandler=null,",
    "__eqDisconnect=()=>{",
    "if(__eqOn&&__eqSrc&&__eqCtx){try{__eqSrc.connect(__eqCtx.destination)}catch{}}",
    "if(__eqSrc&&KRs.length){try{__eqSrc.disconnect(KRs[0])}catch{}}",
    "KRs.forEach(n=>{try{n.disconnect()}catch{}});KRs=[];__eqOn=false;__eqKey='';",
    "window.__ytmEqState={patched:true,active:false,activePreset:null,activePresetLabel:null,topology:'series',preampDb:0,sampleRate:__eqCtx?.sampleRate||null,filterCount:0,filters:[]};",
    "},",
    "__eqResolve=(cfg)=>{",
    "const activeId=__eqPresetOrder.find(id=>Boolean(cfg?.presets?.[id]))||null;",
    "const presetObj=activeId?__eqPresetDefs[activeId]:null;",
    "const customFilters=Array.isArray(cfg?.filters)?cfg.filters:[];",
    "const legacyFilters=WRs.filter(k=>cfg?.presets?.[k]).map(k=>GRs[k]);",
    "const specs=(presetObj?presetObj.filters:[]).concat(customFilters).concat(legacyFilters).filter(f=>f&&typeof f.type==='string'&&typeof f.frequency==='number');",
    "const maxBoost=Math.max(0,...specs.map(f=>Number(f.gain)||0));",
    "let preampDb=0;",
    "if(presetObj&&typeof presetObj.preampDb==='number'&&customFilters.length===0&&legacyFilters.length===0)preampDb=presetObj.preampDb;",
    "else if(specs.length){",
    "if(typeof cfg?.preampDb==='number'&&!presetObj)preampDb=cfg.preampDb;",
    "else preampDb=maxBoost>0?-(maxBoost+0.2):0;",
    "}",
    "return {activeId,activeLabel:presetObj?.label||null,preampDb,specs};",
    "},",
    "__eqApply=(src,ctx,cfg)=>{",
    "if(!(src&&ctx))return;",
    "__eqSrc=src;__eqCtx=ctx;__eqCfg=cfg;window.__ytmAudioGraph={audioSource:src,audioContext:ctx};",
    "const {activeId,activeLabel,preampDb,specs}=__eqResolve(cfg);",
    "const nextKey=JSON.stringify({activeId,preampDb,specs});",
    "if(__eqOn&&__eqSrc===src&&__eqCtx===ctx&&__eqKey===nextKey)return;",
    "__eqDisconnect();",
    "if(!specs.length&&preampDb===0){",
    "window.__ytmEqState={patched:true,active:false,bypassed:true,loudnessMatched:true,limiter:false,activePreset:activeId,activePresetLabel:activeLabel,topology:'series',preampDb:0,sampleRate:ctx.sampleRate,filterCount:0,filters:[]};",
    "return;",
    "}",
    "const preamp=ctx.createGain();preamp.gain.value=Math.pow(10,preampDb/20);",
    "const biquads=specs.map(f=>{const r=ctx.createBiquadFilter();r.type=f.type;r.frequency.value=f.frequency;if(typeof f.Q==='number')r.Q.value=f.Q;if(typeof f.gain==='number')r.gain.value=f.gain;return r;});",
    "const chain=[preamp,...biquads];",
    "let hasLimiter=false;",
    "if(biquads.length){",
    "const lim=ctx.createDynamicsCompressor();lim.threshold.value=-1;lim.knee.value=0;lim.ratio.value=20;lim.attack.value=0.002;lim.release.value=0.08;",
    "chain.push(lim);hasLimiter=true;",
    "}",
    "for(let i=0;i<chain.length-1;i++)chain[i].connect(chain[i+1]);",
    "chain[chain.length-1].connect(ctx.destination);",
    "try{src.disconnect(ctx.destination)}catch{}",
    "src.connect(chain[0]);",
    "KRs=chain;__eqOn=true;__eqKey=nextKey;",
    "window.__ytmEqState={patched:true,active:true,loudnessMatched:true,limiter:hasLimiter,activePreset:activeId,activePresetLabel:activeLabel,topology:'series',preampDb,sampleRate:ctx.sampleRate,filterCount:biquads.length,filters:specs};",
    "},",
    "qRs=ou({name:()=>W(`plugins.equalizer.name`),description:()=>W(`plugins.equalizer.description`),restartNeeded:!1,addedVersion:`3.7.X`,config:{enabled:!1,filters:[],presets:{\"airpods4-warm-neutral\":!0}},renderer:{",
    "async start({getConfig:e}){",
    "__eqCfg=await e();",
    "const r=__eqResolve(__eqCfg);",
    "window.__ytmEqState={patched:true,active:false,waitingForAudio:true,activePreset:r.activeId,activePresetLabel:r.activeLabel,topology:'series',preampDb:r.preampDb,filterCount:r.specs.length};",
    "__eqHandler=({detail:{audioSource:s,audioContext:c}})=>{if(s&&c)__eqApply(s,c,__eqCfg)};",
    "document.addEventListener(`peard:audio-can-play`,__eqHandler,{passive:!0});",
    "const g=window.__ytmAudioGraph;if(g?.audioSource&&g?.audioContext)__eqApply(g.audioSource,g.audioContext,__eqCfg);",
    "},",
    "onPlayerApiReady(){",
    "const g=window.__ytmAudioGraph;if(g?.audioSource&&g?.audioContext&&__eqCfg)__eqApply(g.audioSource,g.audioContext,__eqCfg);",
    "},",
    "onConfigChange(e){",
    "__eqCfg=e;",
    "const g=window.__ytmAudioGraph;",
    "if(__eqSrc&&__eqCtx)__eqApply(__eqSrc,__eqCtx,e);",
    "else if(g?.audioSource&&g?.audioContext)__eqApply(g.audioSource,g.audioContext,e);",
    "},",
    "stop(){",
    "if(__eqHandler){document.removeEventListener(`peard:audio-can-play`,__eqHandler);__eqHandler=null;}",
    "__eqDisconnect();",
    "}}})",
  ].join("");

  let patched = normalized.slice(0, idx) + replacement + normalized.slice(idx + target.length);

  const audioAnchor = "i=new AudioContext,a=i.createMediaElementSource(r);a.connect(i.destination);";
  const aIdx = patched.indexOf(audioAnchor);
  if (aIdx !== -1 && patched.indexOf(audioAnchor, aIdx + 1) === -1) {
    patched =
      patched.slice(0, aIdx) +
      "i=new AudioContext,a=i.createMediaElementSource(r);a.connect(i.destination);window.__ytmAudioGraph={audioSource:a,audioContext:i};" +
      patched.slice(aIdx + audioAnchor.length);
  }

  return patched;
}
