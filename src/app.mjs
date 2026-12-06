import {attach, closeBand, cutLog, newBand, oldCounts, readBand, sealBand} from './bench.mjs';
import {afterStroke, checkOrder, readOrder} from './order.mjs';
import {cells, graph, tags} from './paper.mjs';
import {checkTrial, fit, fixtures, nextStroke} from './receiving.mjs';
import {openArchive, pack} from './archive.mjs';
import {planCatalog} from './plan.mjs';

export function bandCsv(band) {
  return 'paper,join,stroke,mark,a,b,piece_sizes\n' + cutLog(band).map(row =>
    [band.serial, band.join, row.index, row.mark, row.a, row.b, row.sizes.join('/')]
      .map(value => `"${String(value).replaceAll('"','""')}"`).join(',')).join('\n') + '\n';
}

export function trialReceipt(trial) {
  const result = checkTrial(trial);
  return {source:trial.source, fixture:trial.fixture, status:result.status, old:result.old,
    join:trial.sample.join, observations:trial.observations, log:result.log, pieces:result.pieces};
}

if (typeof document !== 'undefined') mount();

function mount() {
  const $ = id => document.getElementById(id);
  const shelf = 'twist-band-archive-v1';
  const keys = Object.keys(fixtures);
  const palette = ['#edcc7b','#bcb6e6','#a8d6ba','#ffc2a6','#a4cfe9','#f4aed0','#d9d7a4','#c7b5a3'];
  const sizes = pieces => pieces.map(piece => piece.length).sort((a,b) => a-b).join(' / ');
  let state = {band:newBand(), order:readOrder(), sealed:null, trials:{}, active:null};
  const $guard = $('order-guard');
  for (const mark of ['', ...graph('twist').filter(link => link.kind !== 'glue').map(link => link.id)]) {
    $guard.add(new Option(mark || '无', mark));
  }

  const text = (id, value) => { $(id).textContent = value; };
  const action = (fn) => {
    try { const result = fn(); text('status', result || ''); }
    catch (error) { text('status', error.message); }
    render();
  };
  const bind = (id, fn) => $(id).addEventListener('click', () => action(fn));
  const setBand = band => { state = {...state, band}; };
  const el = (tag, label, className) => {
    const node = document.createElement(tag);
    node.textContent = label;
    if (className) node.className = className;
    return node;
  };
  function download(name, data, type) {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], {type}));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function drawOld(band) {
    const can = $('legacy');
    const ctx = can.getContext('2d');
    const {sides, lanes, cells:area, cuts} = oldCounts(band);
    ctx.fillStyle = '#fff4d6';
    ctx.fillRect(0,0,can.width,can.height);
    ctx.fillStyle = '#403459';
    for (let x=0;x<sides;x++) for (let y=0;y<lanes;y++) ctx.fillRect(18+x*21,17+y*16,19,14);
    ctx.font = '700 15px monospace';
    ctx.fillText(`CELLS ${area}`,116,27);
    ctx.fillText(`CUTS  ${cuts}`,116,48);
    ctx.font = '12px monospace';
    ctx.fillText('STOCK PROJECTION',18,99);
  }
  function renderMaterial(band, pieces) {
    const nodes = [];
    for (const sector of band.sectors) {
      const column = el('div', '', 'sector');
      column.append(el('strong', `段 ${sector}`));
      for (const cell of cells.filter(id => id.startsWith(`${sector}:`))) {
        const index = pieces.findIndex(piece => piece.includes(cell));
        const tile = el('span', `${cell}${tags[cell] ? ` ${tags[cell]}` : ''}`, 'tile');
        if (index >= 0) tile.style.setProperty('--piece',palette[index % palette.length]);
        column.append(tile);
      }
      nodes.push(column);
    }
    $('strip').replaceChildren(...nodes);
    const edges = band.join ? graph(band.join) : [];
    $('seams').replaceChildren(...edges.filter(link => link.kind === 'glue').map(link => el('li', `${link.id} ${link.a} ↔ ${link.b}`)));
    const groups = [];
    for (const [kind,label] of [['long','顺段纵缝'],['across','跨段横缝']]) {
      if (!edges.length) continue;
      const group = el('fieldset','','');
      group.append(el('legend', label));
      const row = el('div','','actions');
      for (const link of edges.filter(link => link.kind === kind)) {
        const used = band.cuts.includes(link.id);
        const btn = el('button', link.id, used ? 'quiet used' : 'quiet');
        btn.id = `cut-${link.id}`;
        btn.title = `${link.a} ↔ ${link.b}`;
        btn.disabled = used || state.order.guard === link.id || band.cuts.length >= state.order.maxCuts;
        btn.addEventListener('click', () => action(() => setBand(afterStroke(state.band, link.id, state.order))));
        row.append(btn);
      }
      group.append(row);
      groups.push(group);
    }
    $('cuts').replaceChildren(...groups);
  }
  function line(log) {
    return el('li', `${log.mark}  ${log.a} ↔ ${log.b}  → ${[...log.sizes].sort((a,b)=>a-b).join(' / ')}`);
  }
  let planView = null;
  function planGroupLine(group) {
    return `${group.totalCuts}刀 · 小片 ${group.small} 格（${group.sizes.join('/')}）· ${group.cuts.join(' ')}`;
  }
  function renderPlan() {
    const box = $('plan-readout');
    if (!box) return;
    if (!planView) { box.textContent = '尚未计算：点“重算当前取舍”，候选只依据本台当前真实已刀位置。'; return; }
    const cat = planView;
    const lines = [];
    lines.push(`真实前缀 ${cat.prefix.length} 刀（${cat.prefix.join(' ') || '无'}）｜工单 上限 ${cat.order.maxCuts}、小片≥${cat.order.minPiece}${cat.order.guard ? `、护 ${cat.order.guard}` : ''}｜枚举节点 ${cat.enumeration.nodes}、签单目标组 ${cat.enumeration.goalGroupCount}`);
    if (cat.blocked) lines.push(`⚠ ${cat.blocked}`);
    lines.push('Pareto 取舍（刀越少 / 小片留格越多）：');
    for (const group of cat.pareto) lines.push(`  · ${planGroupLine(group)}${group.meetsMin ? '  ✓满足门槛' : '  ✗低于门槛'}`);
    const best = cat.costTable.find(row => row.totalCuts === cat.order.maxCuts) ?? cat.costTable.at(-1);
    if (best) {
      lines.push(`同代价可检查组（${best.totalCuts} 刀，该刀数最佳小片 ${best.bestSmall} 格，共 ${best.goalGroupCount} 组）：`);
      for (const group of best.bestGroups) lines.push(`  · ${planGroupLine(group)}`);
    }
    if (cat.admissible.length) {
      lines.push(`当前工单可采用组 ${cat.admissible.length} 个；最省刀：${planGroupLine(cat.admissible[0])}`);
    }
    box.replaceChildren(...lines.map(text => { const node = document.createElement('div'); node.textContent = text; node.className = 'plan-line'; return node; }));
  }
  function computePlan() {
    planView = planCatalog(state.band, state.order);
    renderPlan();
    return planView.blocked ? `取舍已算：${planView.blocked}` : `取舍已算：Pareto ${planView.pareto.length} 组，可采用 ${planView.admissible.length} 组（未动任何刀）。`;
  }
  function renderReceiver() {
    text('seal-state',state.sealed ? `原封 ${state.sealed.seal}` : '请先合一条完整半扭纸带。');
    $('seal').disabled = !!state.sealed || state.band.join !== 'twist' || state.band.cuts.length !== 0;
    $('fixtures').replaceChildren(...keys.map(key => {
      const button = el('button',fixtures[key].name,'quiet');
      button.id=`fit-${key}`;
      button.disabled=!state.sealed;
      button.setAttribute('aria-pressed',String(state.active === key));
      button.addEventListener('click', () => action(() => {
        state = {...state, active:key, trials:{...state.trials,[key]:state.trials[key] ?? fit(state.sealed,key)}};
      }));
      return button;
    }));
    $('fixture-station').hidden = !state.active;
    if (!state.active) return;
    const trial = state.trials[state.active];
    const checked = checkTrial(trial);
    text('fixture-name',`${fixtures[trial.key].name} · ${trial.fixture}`);
    text('fixture-steps',`${trial.observations.length} / 8 · 实划 ${trial.sample.cuts.length}`);
    text('fixture-old',checked.old === 'signed' ? '旧纸样签收 · 16 格、8 刀' : '旧纸样待证');
    const stateName = {accept:'实夹签收',reject:'实夹退回',pending:'实夹待补'}[checked.status];
    text('fixture-result',`${stateName} · ${sizes(checked.pieces)} 格${trial.observations.some(row=>row.mark===null) ? ' · 末位导槽遮住' : ''}`);
    const log = checked.log.map(line);
    if (trial.observations.at(-1)?.mark === null) log.push(el('li','末位导槽遮住 · 未实划'));
    $('fixture-log').replaceChildren(...log);
    $('next').disabled = trial.observations.length >= 8;
  }
  function render() {
    const {band,order} = state;
    const pieces = readBand(band);
    text('stock-state',`${band.serial} · 已接 ${band.sectors.length} / 4 段${band.join ? ` · ${band.join === 'twist' ? '半扭' : '直胶'}合口` : ''}`);
    $('attach').disabled = band.sectors.length >= 4;
    for (const id of ['straight','twist']) $(id).disabled = Boolean(band.join) || band.sectors.length !== 4;
    drawOld(band);
    renderMaterial(band,pieces);
    text('pieces',band.join ? `实片 ${pieces.length} · 面积 ${sizes(pieces)}` : '合口后可实裁。');
    $('members').replaceChildren(...pieces.map((piece,i) => el('li',`片 ${i+1} · ${piece.join(' · ')}`)));
    $('cut-log').replaceChildren(...cutLog(band).map(line));
    $('order-max').value=order.maxCuts;
    $('order-min').value=order.minPiece;
    $guard.value=order.guard;
    const orderCheck = checkOrder(band,order);
    text('order-readout',`已实 ${orderCheck.count} 刀 · 小片 ${orderCheck.small} 格 · ${orderCheck.ready ? '达到当前工单' : '待完成'}`);
    renderReceiver();
    renderPlan();
  }

  bind('new-band', () => setBand(newBand()));
  bind('attach', () => setBand(attach(state.band,state.band.sectors.length)));
  for (const id of ['straight','twist']) bind(id,() => setBand(closeBand(state.band,id)));
  bind('seal', () => { state = {...state, sealed:sealBand(state.band), active:null, trials:{}}; });
  bind('next', () => {
    const key=state.active;
    state = {...state, trials:{...state.trials,[key]:nextStroke(state.trials[key])}};
  });
  bind('store', () => { localStorage.setItem(shelf,pack(state)); return '本台原档已保存。'; });
  bind('restore', () => { state=openArchive(localStorage.getItem(shelf) || '{}'); return '已重开本台原档。'; });
  bind('get-csv', () => download('band-cuts.csv',bandCsv(state.band),'text/csv'));
  bind('get-archive', () => download('twist-band.json',pack(state),'application/json'));
  bind('get-receipt', () => download('fixture-receipt.json',JSON.stringify(trialReceipt(state.trials[state.active]),null,2),'application/json'));
  bind('get-png', () => $('legacy').toBlob(blob => { if (blob) download('band-old.png',blob,'image/png'); },'image/png'));
  bind('plan-compute', computePlan);
  bind('get-plan-catalog', () => {
    const catalog = planView ?? planCatalog(state.band, state.order);
    download('plan-catalog.json', JSON.stringify(catalog, null, 2), 'application/json');
    return '取舍目录 JSON 已下载（候选未动刀）。';
  });
  $('open-file').addEventListener('change', async event => {
    const file=event.target.files[0];
    if (!file) return;
    try {
      const body = await file.text();
      const record = openArchive(body); // 先完整校验，失败则不替换本台状态
      state = record;
      planView = null;
      text('status', `已冷开原档：${record.band.serial} · 实刀 ${record.band.cuts.length} · 裁夹 ${Object.keys(record.trials).join('/') || '无'}。`);
      render();
    } catch (error) {
      text('status', `导入被拒，本台原状态未动：${error.message}`);
    }
    event.target.value='';
  });
  $('order-form').addEventListener('submit',event => {
    event.preventDefault();
    action(() => {
      state = {...state,order:readOrder({maxCuts:$('order-max').valueAsNumber,minPiece:$('order-min').valueAsNumber,guard:$guard.value})};
      planView = null;
      return '切单已更新，沿用已实刀位；候选请重新计算。';
    });
  });
  // 手机冷开：/?archive=handover/order/l00-half.archive.json
  const archiveParam = new URLSearchParams(location.search).get('archive');
  if (archiveParam) {
    const url = archiveParam.startsWith('/') ? archiveParam : new URL(archiveParam, location.href).pathname;
    fetch(url, {cache: 'no-store'}).then(response => {
      if (!response.ok) throw new RangeError(`原档 HTTP ${response.status}`);
      return response.text();
    }).then(body => {
      const record = openArchive(body);
      state = record;
      planView = null;
      text('status', `手机冷开半档成功：${record.band.serial} · 前缀刀 ${record.band.cuts.join(',') || '无'}。`);
      render();
    }).catch(error => text('status', `?archive 冷开失败：${error.message}`));
  }
  render();
}
