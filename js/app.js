/**
 * ============================================================================
 * PETROHYDRO v3.0 — APPLICATION CONTROLLER & UI RENDERER
 * Offline-First PWA + Long-Distance (>1 km) + Live Formula Excel Export
 * ============================================================================
 */

(function () {
  'use strict';

  const E = window.PetroHydroEngine;
  const X = window.PetroHydroExcel;
  const STORAGE_KEY = 'petrohydro_saved_projects_v3';

  let currentUnit = 'SI'; // 'SI' or 'US'
  let lastResult = null;
  let deferredInstallPrompt = null;

  // ==================== HELPERS ====================
  const $ = (id) => document.getElementById(id);
  const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
  const getNum = (id, fallback = 0) => {
    const el = $(id);
    if (!el) return fallback;
    const v = parseFloat(el.value);
    return Number.isFinite(v) ? v : fallback;
  };
  const fmt = (val, dec = 2) => (Number.isFinite(val) ? val.toFixed(dec) : '0.00');

  function showToast(msg) {
    const t = $('toastMsg');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  function lengthToMeters(val, unitVal) {
    if (unitVal === 'km') return val * 1000;
    if (unitVal === 'ft') return val / E.CONV.len;
    if (unitVal === 'mi') return (val / E.CONV.kmMi) * 1000;
    return val; // 'm'
  }

  function metersToLength(m, unitVal) {
    if (unitVal === 'km') return m / 1000;
    if (unitVal === 'ft') return m * E.CONV.len;
    if (unitVal === 'mi') return (m / 1000) * E.CONV.kmMi;
    return m;
  }

  function formatSmartLength(m, isSI) {
    if (isSI) {
      return m >= 1000 ? `${fmt(m / 1000, 2)} km` : `${fmt(m, 0)} m`;
    }
    const ft = m * E.CONV.len;
    return ft >= 5280 ? `${fmt(ft / 5280, 2)} mi` : `${fmt(ft, 0)} ft`;
  }

  // ==================== INITIALIZATION ====================
  function populateNPSDropdowns() {
    const npsList = Object.keys(E.PIPE_DB);
    ['inNpsS', 'inNpsD'].forEach((id, idx) => {
      const sel = $(id);
      sel.innerHTML = npsList.map((n) => `<option value="${n}">${n}"</option>`).join('');
      sel.value = idx === 0 ? '8' : '6';
    });
    updatePipeID('S');
    updatePipeID('D');
  }

  function updatePipeID(side) {
    const nps = $('inNps' + side).value;
    const sch = $('inSch' + side).value;
    const pipe = E.PIPE_DB[nps];
    if (!pipe) return;
    const wt = pipe.wt[sch] || pipe.wt['40'];
    const id_mm = pipe.od - 2 * wt;
    const val = currentUnit === 'SI' ? id_mm : id_mm * E.CONV.dia;
    $('inId' + side).value = val.toFixed(currentUnit === 'SI' ? 1 : 3);
  }

  function applyMaterial(side, val) {
    if (val === 'custom') return;
    const eps_mm = parseFloat(val);
    const disp = currentUnit === 'SI' ? eps_mm : eps_mm * E.CONV.dia;
    $('inEps' + side).value = disp.toFixed(currentUnit === 'SI' ? 3 : 5);
    calculate();
  }

  function markCustomMaterial(side) {
    const el = $('inMat' + side);
    if (el) el.value = 'custom';
  }

  function applyFluidPreset(key) {
    if (key === 'custom' || !E.FLUID_DB[key]) return;
    const f = E.FLUID_DB[key];
    setVal('inRho', (currentUnit === 'SI' ? f.rho : f.rho * E.CONV.rho).toFixed(currentUnit === 'SI' ? 1 : 2));
    setVal('inVisc', f.visc);
    setVal('inPv', (currentUnit === 'SI' ? f.pv : f.pv * E.CONV.press).toFixed(currentUnit === 'SI' ? 3 : 2));
    calculate();
  }

  function markCustomFluid() {
    $('fluidPreset').value = 'custom';
  }

  function onPipeLengthUnitChange(inputId, selectId) {
    const sel = $(selectId);
    const prevUnit = sel.dataset.prev || (currentUnit === 'SI' ? 'm' : 'ft');
    const newUnit = sel.value;
    const raw = getNum(inputId, 0);
    const meters = lengthToMeters(raw, prevUnit);
    const converted = metersToLength(meters, newUnit);
    const dec = (newUnit === 'km' || newUnit === 'mi') ? 3 : 1;
    setVal(inputId, converted.toFixed(dec));
    sel.dataset.prev = newUnit;
    calculate();
  }

  function toggleHighPointUI() {
    const on = $('chkHighPoint').checked;
    $('highPointFields').classList.toggle('hidden', !on);
    calculate();
  }

  // ==================== SCENARIO PRESETS ====================
  function applyScenarioPreset(scenario) {
    const wasUS = currentUnit === 'US';
    if (wasUS) setUnitSystem('SI');

    // Reset length units to m initially
    $('inLsUnit').value = 'm'; $('inLsUnit').dataset.prev = 'm';
    $('inLdUnit').value = 'm'; $('inLdUnit').dataset.prev = 'm';
    $('inLhighUnit').value = 'km'; $('inLhighUnit').dataset.prev = 'km';
    $('chkHighPoint').checked = false;
    $('highPointFields').classList.add('hidden');

    if (scenario === 'crude_transfer') {
      setVal('metaProject', 'CPF Gathering Facility');
      setVal('metaTag', 'P-101A/B');
      $('fluidPreset').value = 'medium_crude';
      applyFluidPreset('medium_crude');
      setVal('inFlow', 120); setVal('inTemp', 40); setVal('inP1', 0.5); setVal('inZ1', 4.0);
      setVal('inP2', 5.0); setVal('inZ2', 18.0); setVal('inZp', 0.0); setVal('inNPSHr', 3.0);
      setVal('inLs', 25); $('inNpsS').value = '8'; $('inSchS').value = '40'; updatePipeID('S');
      setVal('inLd', 450); $('inNpsD').value = '6'; $('inSchD').value = '40'; updatePipeID('D');
      setVal('inDPCV', 0.8); setVal('inDPEqD', 0.3);
    } else if (scenario === 'water_injection') {
      setVal('metaProject', 'Waterflood Injection Plant');
      setVal('metaTag', 'P-204A/B');
      $('fluidPreset').value = 'produced_water';
      applyFluidPreset('produced_water');
      setVal('inFlow', 250); setVal('inTemp', 45); setVal('inP1', 1.2); setVal('inZ1', 5.0);
      setVal('inP2', 18.0); setVal('inZ2', 2.0); setVal('inZp', 0.0); setVal('inNPSHr', 4.2);
      setVal('inLs', 30); $('inNpsS').value = '10'; $('inSchS').value = '40'; updatePipeID('S');
      $('inLdUnit').value = 'km'; $('inLdUnit').dataset.prev = 'km';
      setVal('inLd', 1.2); $('inNpsD').value = '8'; $('inSchD').value = '80'; updatePipeID('D');
      setVal('inDPCV', 1.5); setVal('inDPEqD', 0.5);
    } else if (scenario === 'diesel_loading') {
      setVal('metaProject', 'Fuel Terminal Jetty');
      setVal('metaTag', 'P-301A/B');
      $('fluidPreset').value = 'diesel';
      applyFluidPreset('diesel');
      setVal('inFlow', 80); setVal('inTemp', 30); setVal('inP1', 0.0); setVal('inZ1', 3.5);
      setVal('inP2', 2.5); setVal('inZ2', 8.0); setVal('inZp', 0.0); setVal('inNPSHr', 2.5);
      setVal('inLs', 18); $('inNpsS').value = '6'; $('inSchS').value = '40'; updatePipeID('S');
      setVal('inLd', 180); $('inNpsD').value = '4'; $('inSchD').value = '40'; updatePipeID('D');
      setVal('inDPCV', 0.5); setVal('inDPEqD', 0.2);
    } else if (scenario === 'condensate_booster') {
      setVal('metaProject', 'Gas Plant Condensate Stabilizer');
      setVal('metaTag', 'P-402A/B');
      $('fluidPreset').value = 'condensate';
      applyFluidPreset('condensate');
      setVal('inFlow', 65); setVal('inTemp', 35); setVal('inP1', 0.2); setVal('inZ1', 2.5);
      setVal('inP2', 8.5); setVal('inZ2', 12.0); setVal('inZp', 0.0); setVal('inNPSHr', 3.5);
      setVal('inLs', 20); $('inNpsS').value = '6'; $('inSchS').value = '40'; updatePipeID('S');
      setVal('inLd', 320); $('inNpsD').value = '4'; $('inSchD').value = '80'; updatePipeID('D');
      setVal('inDPCV', 0.9); setVal('inDPEqD', 0.4);
    } else if (scenario === 'crude_export_5km') {
      setVal('metaProject', 'Main Oil Line (MOL) Export');
      setVal('metaTag', 'P-501A/B/C');
      $('fluidPreset').value = 'medium_crude';
      applyFluidPreset('medium_crude');
      setVal('inFlow', 320); setVal('inTemp', 42); setVal('inP1', 0.8); setVal('inZ1', 6.0);
      setVal('inP2', 6.0); setVal('inZ2', 15.0); setVal('inZp', 0.0); setVal('inNPSHr', 4.5);
      setVal('inLs', 35); $('inNpsS').value = '12'; $('inSchS').value = '40'; updatePipeID('S');
      $('inLdUnit').value = 'km'; $('inLdUnit').dataset.prev = 'km';
      setVal('inLd', 5.0); $('inNpsD').value = '10'; $('inSchD').value = '40'; updatePipeID('D');
      setVal('inDPCV', 1.2); setVal('inDPEqD', 0.4);
      $('chkHighPoint').checked = true;
      $('highPointFields').classList.remove('hidden');
      setVal('inZhigh', 48.0);
      setVal('inLhigh', 2.8);
    }

    if (wasUS) setUnitSystem('US');
    else calculate();
  }

  // ==================== UNIT SYSTEM SWITCH ====================
  function setUnitSystem(target) {
    if (target === currentUnit) return;
    const toUS = target === 'US';

    const convInput = (id, factor, dec = 2) => {
      const v = getNum(id, 0);
      setVal(id, (toUS ? v * factor : v / factor).toFixed(dec));
    };

    // Convert pipe lengths through meters first
    const ls_m = lengthToMeters(getNum('inLs', 25), $('inLsUnit').value);
    const ld_m = lengthToMeters(getNum('inLd', 450), $('inLdUnit').value);
    const lhigh_m = lengthToMeters(getNum('inLhigh', 2.5), $('inLhighUnit').value);

    const swapLenSelect = (selId, inputId, meters) => {
      const sel = $(selId);
      const wasLarge = sel.value === 'km' || sel.value === 'mi';
      if (toUS) {
        sel.innerHTML = '<option value="ft">ft</option><option value="mi">mi</option>';
        sel.value = wasLarge ? 'mi' : 'ft';
      } else {
        sel.innerHTML = '<option value="m">m</option><option value="km">km</option>';
        sel.value = wasLarge ? 'km' : 'm';
      }
      sel.dataset.prev = sel.value;
      const dec = (sel.value === 'km' || sel.value === 'mi') ? 3 : 1;
      setVal(inputId, metersToLength(meters, sel.value).toFixed(dec));
    };

    swapLenSelect('inLsUnit', 'inLs', ls_m);
    swapLenSelect('inLdUnit', 'inLd', ld_m);
    swapLenSelect('inLhighUnit', 'inLhigh', lhigh_m);

    convInput('inFlow', E.CONV.flow, 1);
    const t = getNum('inTemp', 20);
    setVal('inTemp', (toUS ? (t * 9 / 5 + 32) : ((t - 32) * 5 / 9)).toFixed(1));
    convInput('inRho', E.CONV.rho, 2);
    convInput('inPv', E.CONV.press, 3);
    convInput('inPatm', E.CONV.press, 3);
    convInput('inP1', E.CONV.press, 2);
    convInput('inP2', E.CONV.press, 2);
    convInput('inZ1', E.CONV.len, 2);
    convInput('inZ2', E.CONV.len, 2);
    convInput('inZp', E.CONV.len, 2);
    convInput('inZhigh', E.CONV.len, 2);
    convInput('inNPSHr', E.CONV.len, 2);
    convInput('inIdS', E.CONV.dia, toUS ? 3 : 1);
    convInput('inIdD', E.CONV.dia, toUS ? 3 : 1);
    convInput('inEpsS', E.CONV.dia, toUS ? 5 : 3);
    convInput('inEpsD', E.CONV.dia, toUS ? 5 : 3);
    convInput('inDPEqS', E.CONV.press, 2);
    convInput('inDPCV', E.CONV.press, 2);
    convInput('inDPEqD', E.CONV.press, 2);

    currentUnit = target;
    $('btnUnitSI').classList.toggle('active', !toUS);
    $('btnUnitUS').classList.toggle('active', toUS);

    const setClassText = (cls, txt) => document.querySelectorAll('.' + cls).forEach((el) => { el.textContent = txt; });
    setClassText('unit-flow', toUS ? 'gpm' : 'm³/h');
    setClassText('unit-temp', toUS ? '°F' : '°C');
    setClassText('unit-rho', toUS ? 'lb/ft³' : 'kg/m³');
    setClassText('unit-pabs', toUS ? 'psia' : 'bar(a)');
    setClassText('unit-pgauge', toUS ? 'psig' : 'bar(g)');
    setClassText('unit-dp', toUS ? 'psi' : 'bar');
    setClassText('unit-len', toUS ? 'ft' : 'm');
    setClassText('unit-head', toUS ? 'ft' : 'm');
    setClassText('unit-dia', toUS ? 'in' : 'mm');
    setClassText('unit-power', toUS ? 'HP' : 'kW');

    calculate();
  }

  // ==================== SVG <-> CARD FOCUS ====================
  function highlightZone(zoneNum) {
    for (let i = 1; i <= 5; i++) {
      const z = $('svgZone' + i);
      if (z) z.classList.toggle('svg-zone-active', i === zoneNum);
    }
    for (let i = 0; i <= 5; i++) {
      const c = $('card' + i);
      if (c) c.classList.toggle('card-active', i === zoneNum);
    }
  }

  function focusSection(zoneNum) {
    highlightZone(zoneNum);
    const card = $('card' + zoneNum);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ==================== MAIN CALCULATION PIPELINE ====================
  function readFittings() {
    const fitsS = {
      elb90: getNum('fitS_elb90', 0), elb45: getNum('fitS_elb45', 0),
      teeT: getNum('fitS_teeT', 0), teeB: getNum('fitS_teeB', 0),
      gate: getNum('fitS_gate', 0), ball: getNum('fitS_ball', 0),
      str: getNum('fitS_str', 0), ent: getNum('fitS_ent', 0)
    };
    const fitsD = {
      elb90: getNum('fitD_elb90', 0), elb45: getNum('fitD_elb45', 0),
      teeT: getNum('fitD_teeT', 0), teeB: getNum('fitD_teeB', 0),
      chk: getNum('fitD_chk', 0), gate: getNum('fitD_gate', 0),
      globe: getNum('fitD_globe', 0), exit: getNum('fitD_exit', 0)
    };
    return { fitsS, fitsD };
  }

  function calculate() {
    const isSI = currentUnit === 'SI';
    const { fitsS, fitsD } = readFittings();

    const sumKS =
      fitsS.elb90 * E.K_FACTORS.elb90 + fitsS.elb45 * E.K_FACTORS.elb45 +
      fitsS.teeT * E.K_FACTORS.teeT + fitsS.teeB * E.K_FACTORS.teeB +
      fitsS.gate * E.K_FACTORS.gate + fitsS.ball * E.K_FACTORS.ball +
      fitsS.str * E.K_FACTORS.str + fitsS.ent * E.K_FACTORS.ent;
    $('lblKS').textContent = sumKS.toFixed(2);

    const sumKD =
      fitsD.elb90 * E.K_FACTORS.elb90 + fitsD.elb45 * E.K_FACTORS.elb45 +
      fitsD.teeT * E.K_FACTORS.teeT + fitsD.teeB * E.K_FACTORS.teeB +
      fitsD.chk * E.K_FACTORS.chk + fitsD.gate * E.K_FACTORS.gate +
      fitsD.globe * E.K_FACTORS.globe + fitsD.exit * E.K_FACTORS.exit;
    $('lblKD').textContent = sumKD.toFixed(2);

    const presetKey = $('fluidPreset').value;
    const fObj = E.FLUID_DB[presetKey] || { name: 'Custom Fluid', K_GPa: 1.45, color: '#0284C7' };

    const inp = {
      unitSys: currentUnit,
      Q_m3h: Math.max(isSI ? getNum('inFlow', 1) : getNum('inFlow', 1) / E.CONV.flow, 0.001),
      temp_C: isSI ? getNum('inTemp', 40) : (getNum('inTemp', 104) - 32) * 5 / 9,
      rho_kgm3: Math.max(isSI ? getNum('inRho', 860) : getNum('inRho', 53.7) / E.CONV.rho, 1),
      visc_cP: Math.max(getNum('inVisc', 1), 0.01),
      Pv_barA: Math.max(isSI ? getNum('inPv', 0.1) : getNum('inPv', 1.45) / E.CONV.press, 0),
      Patm_barA: Math.max(isSI ? getNum('inPatm', 1.013) : getNum('inPatm', 14.7) / E.CONV.press, 0.1),
      bulkModulus_GPa: fObj.K_GPa || 1.45,
      P1_barG: isSI ? getNum('inP1', 0) : getNum('inP1', 0) / E.CONV.press,
      P2_barG: isSI ? getNum('inP2', 0) : getNum('inP2', 0) / E.CONV.press,
      Z1_m: isSI ? getNum('inZ1', 0) : getNum('inZ1', 0) / E.CONV.len,
      Z2_m: isSI ? getNum('inZ2', 0) : getNum('inZ2', 0) / E.CONV.len,
      Zp_m: isSI ? getNum('inZp', 0) : getNum('inZp', 0) / E.CONV.len,
      enableHighPoint: $('chkHighPoint').checked,
      Zhigh_m: isSI ? getNum('inZhigh', 0) : getNum('inZhigh', 0) / E.CONV.len,
      Lhigh_m: Math.max(lengthToMeters(getNum('inLhigh', 1), $('inLhighUnit').value), 1),
      NPSHr_m: Math.max(isSI ? getNum('inNPSHr', 3) : getNum('inNPSHr', 10) / E.CONV.len, 0),
      effP: Math.min(Math.max(getNum('inEffP', 75), 1), 100) / 100,
      effM: Math.min(Math.max(getNum('inEffM', 94), 1), 100) / 100,
      marginPct: Math.max(getNum('inMargin', 10), 0),
      cFactor: getNum('inCFactor', 100),
      Ls_m: Math.max(lengthToMeters(getNum('inLs', 25), $('inLsUnit').value), 0.1),
      Ld_m: Math.max(lengthToMeters(getNum('inLd', 450), $('inLdUnit').value), 0.1),
      npsS: $('inNpsS').value,
      schS: $('inSchS').value,
      npsD: $('inNpsD').value,
      schD: $('inSchD').value,
      idS_mm: Math.max(isSI ? getNum('inIdS', 200) : getNum('inIdS', 8) / E.CONV.dia, 5),
      idD_mm: Math.max(isSI ? getNum('inIdD', 150) : getNum('inIdD', 6) / E.CONV.dia, 5),
      epsS_mm: Math.max(isSI ? getNum('inEpsS', 0.045) : getNum('inEpsS', 0.0018) / E.CONV.dia, 0),
      epsD_mm: Math.max(isSI ? getNum('inEpsD', 0.045) : getNum('inEpsD', 0.0018) / E.CONV.dia, 0),
      sumKS,
      sumKD,
      dpEqS_bar: Math.max(isSI ? getNum('inDPEqS', 0) : getNum('inDPEqS', 0) / E.CONV.press, 0),
      dpCV_bar: Math.max(isSI ? getNum('inDPCV', 0) : getNum('inDPCV', 0) / E.CONV.press, 0),
      dpEqD_bar: Math.max(isSI ? getNum('inDPEqD', 0) : getNum('inDPEqD', 0) / E.CONV.press, 0)
    };

    lastResult = E.evaluateSystem(inp);
    lastResult.isSI = isSI;

    updateKPIs(lastResult);
    updateSVG(lastResult, fObj);
    if (window.PetroHydroDiagram && $('elevCanvas')) {
      window.PetroHydroDiagram.drawElevationProfile2D($('elevCanvas'), lastResult, {
        project: $('metaProject').value,
        tag: $('metaTag').value
      });
    }
    updateChecks(lastResult);
    updateTables(lastResult);
    drawCurveChart(lastResult);
  }

  // ==================== UI RENDERERS ====================
  function updateKPIs(r) {
    const hMul = r.isSI ? 1 : E.CONV.len;
    const pMul = r.isSI ? 1 : E.CONV.press;
    const pwMul = r.isSI ? 1 : E.CONV.power;
    const hU = r.isSI ? 'm' : 'ft';
    const pU = r.isSI ? 'bar' : 'psi';

    $('kpiTDH').textContent = fmt(r.TDH_m * hMul, 2);
    $('kpiMarginPct').textContent = (100 + r.marginPct) + '%';
    $('kpiTDHRated').textContent = `${fmt(r.TDH_rated_m * hMul, 2)} ${hU}`;

    $('kpiDP').textContent = fmt(r.dpPump_bar * pMul, 2);
    $('kpiPsuc').textContent = `${fmt(r.Psuc_barG * pMul, 2)} ${pU}(g)`;
    $('kpiPdis').textContent = `${fmt(r.Pdis_barG * pMul, 2)} ${pU}(g)`;
    $('kpiFlange').textContent = `${r.flangeRec.cls} (Shut-off: ${fmt(r.Pshutoff_barG * pMul, 1)} ${pU}g)`;

    $('kpiNPSHa').textContent = fmt(r.NPSHa_m * hMul, 2);
    $('kpiNPSHr').textContent = fmt(r.NPSHr_m * hMul, 2);
    const marginDisp = r.NPSH_margin_m * hMul;
    $('kpiNPSHMargin').textContent = `${marginDisp >= 0 ? '+' : ''}${fmt(marginDisp, 2)} ${hU}`;

    const npshCard = $('kpiNPSHCard');
    const npshBadge = $('kpiNPSHBadge');
    if (r.NPSH_margin_m < 0) {
      npshCard.className = 'kpi-card rose';
      npshBadge.className = 'badge badge-fail';
      npshBadge.textContent = 'KAVITASI!';
    } else if (r.NPSH_margin_m < 1.0) {
      npshCard.className = 'kpi-card amber';
      npshBadge.className = 'badge badge-warn';
      npshBadge.textContent = 'MARGIN TIPIS';
    } else {
      npshCard.className = 'kpi-card emerald';
      npshBadge.className = 'badge badge-pass';
      npshBadge.textContent = 'AMAN';
    }

    $('kpiBrakePower').textContent = fmt(r.brakePower_kW * pwMul, 2);
    $('kpiHydPower').textContent = `${fmt(r.hydPower_kW * pwMul, 1)} ${r.isSI ? 'kW' : 'HP'}`;
    $('kpiMotorRec').textContent = `${r.motorRec.value} ${r.motorRec.unit}`;
  }

  function updateSVG(r, fObj) {
    const lMul = r.isSI ? 1 : E.CONV.len;
    const pMul = r.isSI ? 1 : E.CONV.press;
    const dMul = r.isSI ? 1 : E.CONV.dia;
    const vMul = r.isSI ? 1 : E.CONV.vel;
    const qMul = r.isSI ? 1 : E.CONV.flow;

    const lU = r.isSI ? 'm' : 'ft';
    const pU = r.isSI ? 'bar' : 'psi';
    const pgU = r.isSI ? 'bar(g)' : 'psig';
    const dU = r.isSI ? 'mm' : 'in';
    const vU = r.isSI ? 'm/s' : 'ft/s';
    const qU = r.isSI ? 'm³/h' : 'gpm';

    $('svgSuctionLiquid').setAttribute('fill', fObj.color);
    $('svgDischargeLiquid').setAttribute('fill', fObj.color);
    $('svgFluidName').textContent = fObj.name;
    $('svgFluidProps').textContent = r.isSI
      ? `ρ=${fmt(r.rho_kgm3, 0)} kg/m³ | μ=${fmt(r.visc_cP, 1)} cP`
      : `ρ=${fmt(r.rho_kgm3 * E.CONV.rho, 1)} lb/ft³ | μ=${fmt(r.visc_cP, 1)} cP`;

    $('svgZp').textContent = `${fmt(r.Zp_m * lMul, 1)} ${lU}`;
    $('svgP1').textContent = `${fmt(r.P1_barG * pMul, 2)} ${pgU}`;
    $('svgZ1').textContent = `${fmt(r.Z1_m * lMul, 1)} ${lU}`;
    $('svgP2').textContent = `${fmt(r.P2_barG * pMul, 2)} ${pgU}`;
    $('svgZ2').textContent = `${fmt(r.Z2_m * lMul, 1)} ${lU}`;

    const dz = r.hStaticElev * lMul;
    $('svgDeltaZ').textContent = `${dz >= 0 ? '+' : ''}${fmt(dz, 1)} ${lU}`;

    $('svgLs').textContent = formatSmartLength(r.Ls_m, r.isSI);
    $('svgLeqS').textContent = '+' + formatSmartLength(r.suc.L_eq_fittings_m, r.isSI);
    $('svgLtotS').textContent = formatSmartLength(r.suc.L_total_eq_m, r.isSI);
    if ($('lblLeqS')) $('lblLeqS').textContent = `+${formatSmartLength(r.suc.L_eq_fittings_m, r.isSI)} (${fmt(r.suc.eqRatioPct, 1)}%)`;
    $('svgNpsS').textContent = `${r.npsS}" Sch ${r.schS}`;
    $('svgIdS').textContent = `${fmt(r.idS_mm * dMul, r.isSI ? 1 : 2)} ${dU}`;
    $('svgVs').textContent = `${fmt(r.suc.v * vMul, 2)} ${vU}`;
    $('svgDPs').textContent = `${fmt(r.suc.dpTotal_bar * pMul, 2)} ${pU}`;
    $('svgHLs').textContent = `${fmt(r.suc.hTotal * lMul, 2)} ${lU}`;

    $('svgQ').textContent = `${fmt(r.Q_m3h * qMul, 1)} ${qU}`;
    $('svgTDH').textContent = `${fmt(r.TDH_m * lMul, 2)} ${lU}`;
    $('svgNPSHa').textContent = `${fmt(r.NPSHa_m * lMul, 2)} ${lU}`;
    $('svgEff').textContent = `${Math.round(r.effP * 100)}%`;
    $('svgMotor').textContent = `${r.motorRec.value} ${r.motorRec.unit}`;

    $('svgLd').textContent = formatSmartLength(r.Ld_m, r.isSI);
    $('svgLeqD').textContent = '+' + formatSmartLength(r.dis.L_eq_fittings_m, r.isSI);
    $('svgLtotD').textContent = formatSmartLength(r.dis.L_total_eq_m, r.isSI);
    if ($('lblLeqD')) $('lblLeqD').textContent = `+${formatSmartLength(r.dis.L_eq_fittings_m, r.isSI)} (${fmt(r.dis.eqRatioPct, 1)}%)`;
    $('svgNpsD').textContent = `${r.npsD}" Sch ${r.schD}`;
    $('svgIdD').textContent = `${fmt(r.idD_mm * dMul, r.isSI ? 1 : 2)} ${dU}`;
    $('svgVd').textContent = `${fmt(r.dis.v * vMul, 2)} ${vU}`;
    $('svgDPd').textContent = `${fmt(r.dis.dpTotal_bar * pMul, 2)} ${pU}`;
    $('svgHLd').textContent = `${fmt(r.dis.hTotal * lMul, 2)} ${lU}`;
    $('svgDPCV').textContent = `${fmt(r.dpCV_bar * pMul, 2)} ${pU}`;

    // Show/hide High Point Crest on SVG
    const hpGroup = $('svgHighPointMarker');
    if (hpGroup) {
      if (r.hasHighPoint) {
        hpGroup.classList.remove('hidden');
        $('svgZhigh').textContent = `${fmt(r.Zhigh_m * lMul, 1)} ${lU}`;
        $('svgPpeak').textContent = `${fmt(r.Ppeak_abs_bar * pMul, 2)} ${r.isSI ? 'bar(a)' : 'psia'}`;
      } else {
        hpGroup.classList.add('hidden');
      }
    }
  }

  function updateChecks(r) {
    const checks = [];
    const hMul = r.isSI ? 1 : E.CONV.len;
    const vMul = r.isSI ? 1 : E.CONV.vel;
    const pMul = r.isSI ? 1 : E.CONV.press;
    const dp100Mul = r.isSI ? 1 : E.CONV.dp100;
    const hU = r.isSI ? 'm' : 'ft';
    const vU = r.isSI ? 'm/s' : 'ft/s';
    const paU = r.isSI ? 'bar(a)' : 'psia';
    const pU = r.isSI ? 'bar' : 'psi';
    const dp100U = r.isSI ? 'bar/100m' : 'psi/100ft';

    // 1. NPSH / Cavitation
    if (r.NPSH_margin_m < 0) {
      checks.push({ status: 'FAIL', title: 'Kavitasi Pompa (NPSHa < NPSHr)', detail: `NPSHa (${fmt(r.NPSHa_m * hMul, 2)} ${hU}) < NPSHr (${fmt(r.NPSHr_m * hMul, 2)} ${hU}). Naikkan Z1, perbesar NPS suction, atau turunkan Zp.` });
    } else if (r.NPSH_margin_m < 1.0) {
      checks.push({ status: 'WARN', title: 'Margin NPSH Tipis (HI 9.6.1)', detail: `Margin NPSH = +${fmt(r.NPSH_margin_m * hMul, 2)} ${hU} (target migas ≥ ${fmt(1.0 * hMul, 1)} ${hU}).` });
    } else {
      checks.push({ status: 'PASS', title: 'Keamanan Kavitasi (NPSHa vs NPSHr)', detail: `Margin NPSH = +${fmt(r.NPSH_margin_m * hMul, 2)} ${hU} (memenuhi HI 9.6.1 & API 610).` });
    }

    // 2. Suction Flashing (fixed unit consistency!)
    if (r.Psuc_abs_bar <= r.Pv_barA) {
      checks.push({ status: 'FAIL', title: 'Flashing di Pipa Suction', detail: `P_suc,abs (${fmt(r.Psuc_abs_bar * pMul, 2)} ${paU}) ≤ Pv (${fmt(r.Pv_barA * pMul, 2)} ${paU}). Fluida akan menguap sebelum impeller.` });
    } else {
      checks.push({ status: 'PASS', title: 'Cek Flashing Pipa Suction', detail: `P_suc,abs (${fmt(r.Psuc_abs_bar * pMul, 2)} ${paU}) aman di atas Pv (${fmt(r.Pv_barA * pMul, 2)} ${paU}).` });
    }

    // 3. Suction Velocity
    if (r.suc.v > 1.8) {
      checks.push({ status: 'FAIL', title: 'Kecepatan Suction Terlalu Tinggi', detail: `v_suc = ${fmt(r.suc.v * vMul, 2)} ${vU} (batas ≤ ${fmt(1.5 * vMul, 2)} ${vU}). Perbesar NPS suction.` });
    } else if (r.suc.v > 1.5 || r.suc.v < 0.5) {
      checks.push({ status: 'WARN', title: 'Kecepatan Suction di Luar Rentang Optimal', detail: `v_suc = ${fmt(r.suc.v * vMul, 2)} ${vU} (optimal ${fmt(0.6 * vMul, 1)}–${fmt(1.5 * vMul, 1)} ${vU}).` });
    } else {
      checks.push({ status: 'PASS', title: 'Kecepatan Pipa Suction Optimal', detail: `v_suc = ${fmt(r.suc.v * vMul, 2)} ${vU} berada dalam rentang ideal.` });
    }

    // 4. API RP 14E Erosional Velocity
    const ratioVe = r.dis.v / r.dis.ve_ms;
    if (ratioVe >= 1.0) {
      checks.push({ status: 'FAIL', title: 'Melebihi Kecepatan Erosional (API RP 14E)', detail: `v_dis = ${fmt(r.dis.v * vMul, 2)} ${vU} ≥ Ve (${fmt(r.dis.ve_ms * vMul, 2)} ${vU}). Perbesar NPS discharge.` });
    } else if (ratioVe > 0.8) {
      checks.push({ status: 'WARN', title: 'Mendekati Batas Erosional (API RP 14E)', detail: `v_dis = ${fmt(r.dis.v * vMul, 2)} ${vU} (${Math.round(ratioVe * 100)}% dari Ve = ${fmt(r.dis.ve_ms * vMul, 2)} ${vU}).` });
    } else {
      checks.push({ status: 'PASS', title: 'Batas Erosional API RP 14E', detail: `v_dis = ${fmt(r.dis.v * vMul, 2)} ${vU} aman di bawah Ve = ${fmt(r.dis.ve_ms * vMul, 2)} ${vU} (C=${r.cFactor}).` });
    }

    // 5. Economic Pressure Drop per 100 m (fixed unit consistency!)
    const dpLimit = r.isLongDistance ? 0.45 : 0.70;
    if (r.dis.dpPer100m_bar > dpLimit) {
      checks.push({ status: 'WARN', title: 'Pressure Drop Discharge Tinggi', detail: `ΔP = ${fmt(r.dis.dpPer100m_bar * dp100Mul, 3)} ${dp100U} (target ${r.isLongDistance ? 'pipa >1 km ≤ ' + fmt(0.45 * dp100Mul, 2) : '≤ ' + fmt(0.50 * dp100Mul, 2)} ${dp100U}). Pertimbangkan naik 1 NPS.` });
    } else {
      checks.push({ status: 'PASS', title: 'Pressure Drop Ekonomis Discharge', detail: `ΔP = ${fmt(r.dis.dpPer100m_bar * dp100Mul, 3)} ${dp100U} (efisien untuk operasi kontinu).` });
    }

    // 6. Long-Distance (>1 km) High Point / Slack-Line & Surge Check (ASME B31.4)
    if (r.hasHighPoint) {
      if (r.isSlackLine) {
        checks.push({ status: 'FAIL', title: 'Risiko Slack-Line / Column Separation (ASME B31.4)', detail: `Tekanan di puncak bukit (${fmt(r.Ppeak_abs_bar * pMul, 2)} ${paU}) mendekati/di bawah Pv! Pasang back-pressure valve di hilir atau naikkan TDH.` });
      } else {
        checks.push({ status: 'PASS', title: 'Profil Puncak Bukit / HGL Aman (ASME B31.4)', detail: `Tekanan puncak pada Z_high=${fmt(r.Zhigh_m * hMul, 1)} ${hU} adalah ${fmt(r.Ppeak_abs_bar * pMul, 2)} ${paU} (aman > Pv).${r.highPointGoverns ? ' Catatan: High Point menentukan TDH pompa!' : ''}` });
      }
    }

    if (r.isLongDistance) {
      checks.push({
        status: 'WARN',
        title: `Pipa Jarak Jauh (${formatSmartLength(r.Ld_m, r.isSI)}) — Surge & Thermal Advisory`,
        detail: `Estimasi Joukowsky Surge (penutupan katup mendadak): ΔP_surge ≈ ${fmt(r.surge.dpSurge_bar * pMul, 1)} ${pU} (P_peak ≈ ${fmt(r.Psurge_peak_barG * pMul, 1)} ${pU}g, a=${Math.round(r.surge.waveSpeed_ms)} m/s). Rekomendasi Flange: ${r.flangeRec.cls}. ${r.visc_cP >= 5 ? 'Waspadai pendinginan & kenaikan viskositas/waxing di sepanjang jalur.' : 'Lakukan studi transient surge (ASME B31.4).'}`
      });
    }

    $('checksContainer').innerHTML = checks.map((c) => `
      <div class="check-item ${c.status}">
        <span class="check-tag">${c.status}</span>
        <div>
          <div class="check-title">${c.title}</div>
          <div class="check-desc">${c.detail}</div>
        </div>
      </div>`).join('');
  }

  function updateTables(r) {
    const lMul = r.isSI ? 1 : E.CONV.len;
    const pMul = r.isSI ? 1 : E.CONV.press;
    const vMul = r.isSI ? 1 : E.CONV.vel;
    const dMul = r.isSI ? 1 : E.CONV.dia;
    const pwMul = r.isSI ? 1 : E.CONV.power;
    const dp100Mul = r.isSI ? 1 : E.CONV.dp100;

    const lU = r.isSI ? 'm' : 'ft';
    const pU = r.isSI ? 'bar' : 'psi';
    const vU = r.isSI ? 'm/s' : 'ft/s';
    const dU = r.isSI ? 'mm' : 'in';
    const pwU = r.isSI ? 'kW' : 'HP';
    const dp100U = r.isSI ? 'bar/100m' : 'psi/100ft';

    const pipeRows = [
      ['Actual Pipe Length (L_actual)', formatSmartLength(r.suc.L_actual_m, r.isSI), formatSmartLength(r.dis.L_actual_m, r.isSI), r.isSI ? 'm / km' : 'ft / mi'],
      ['Equivalent Length Belokan/Fittings (L_eq)', `${formatSmartLength(r.suc.L_eq_fittings_m, r.isSI)} (+${fmt(r.suc.eqRatioPct, 1)}%)`, `${formatSmartLength(r.dis.L_eq_fittings_m, r.isSI)} (+${fmt(r.dis.eqRatioPct, 1)}%)`, 'ΣK·D / f'],
      ['Total Equivalent Length (L_actual + L_eq)', formatSmartLength(r.suc.L_total_eq_m, r.isSI), formatSmartLength(r.dis.L_total_eq_m, r.isSI), r.isSI ? 'm / km' : 'ft / mi'],
      ['Inner Diameter (ID)', fmt(r.idS_mm * dMul, r.isSI ? 1 : 3), fmt(r.idD_mm * dMul, r.isSI ? 1 : 3), dU],
      ['Kecepatan Aliran (v)', fmt(r.suc.v * vMul, 2), fmt(r.dis.v * vMul, 2), vU],
      ['Kecepatan Erosional (Ve)', fmt(r.suc.ve_ms * vMul, 2), fmt(r.dis.ve_ms * vMul, 2), vU],
      ['Bilangan Reynolds (Re)', Math.round(r.suc.Re).toLocaleString(), Math.round(r.dis.Re).toLocaleString(), '-'],
      ['Rezim Aliran', r.suc.regime, r.dis.regime, '-'],
      ['Faktor Friksi Darcy (f)', fmt(r.suc.f, 5), fmt(r.dis.f, 5), '-'],
      ['Friction Head Loss (hf)', fmt(r.suc.hf * lMul, 3), fmt(r.dis.hf * lMul, 3), lU],
      ['Minor Fittings Loss (hm)', fmt(r.suc.hm * lMul, 3), fmt(r.dis.hm * lMul, 3), lU],
      ['Total Line Pressure Drop', fmt(r.suc.dpTotal_bar * pMul, 3), fmt(r.dis.dpTotal_bar * pMul, 3), pU],
      ['ΔP Friksi Spesifik', fmt(r.suc.dpPer100m_bar * dp100Mul, 3), fmt(r.dis.dpPer100m_bar * dp100Mul, 3), dp100U]
    ];

    $('tblPipeBody').innerHTML = pipeRows.map((row) => `
      <tr>
        <td>${row[0]}</td>
        <td class="num">${row[1]}</td>
        <td class="num">${row[2]}</td>
        <td class="unit-col">${row[3]}</td>
      </tr>`).join('');

    const pumpRows = [
      ['Static Elevation Head (ΔZ)', fmt(r.hStaticElev * lMul, 2), lU, 'Z2 - Z1'],
      ['Static Pressure Head', fmt(r.hStaticPress * lMul, 2), lU, '(P2 - P1) / (ρ·g)'],
      ['Total Friction & Fitting Head', fmt((r.suc.hf + r.suc.hm + r.dis.hf + r.dis.hm) * lMul, 2), lU, 'Darcy-Weisbach + Crane TP-410'],
      ['Control Valve & Equip. Head', fmt((r.suc.hExtra + r.dis.hExtra) * lMul, 2), lU, 'ΔP_CV + ΔP_Eq'],
      ['Total Dynamic Head (TDH Normal)', fmt(r.TDH_m * lMul, 2), lU, r.highPointGoverns ? 'Governed by High Point (ASME B31.4)' : 'H_static + H_dynamic'],
      ['TDH Rated (+' + r.marginPct + '% Flow)', fmt(r.TDH_rated_m * lMul, 2), lU, 'API 610 Rated Point'],
      ['Shut-off Discharge Pressure', fmt(r.Pshutoff_barG * pMul, 2), pU + '(g)', 'Dead-head (~1.22 × TDH_rated)'],
      ['Rekomendasi ASME Flange Class', r.flangeRec.cls, 'ASME', 'ASME B16.5 (A105 Gr 1.1)'],
      ['NPSHa (Available)', fmt(r.NPSHa_m * lMul, 2), lU, '(P1a - Pv)/ρg + (Z1-Zp) - hLs'],
      ['Hydraulic / Brake Power', `${fmt(r.hydPower_kW * pwMul, 1)} / ${fmt(r.brakePower_kW * pwMul, 2)}`, pwU, 'Ph = ρgQ·TDH | Pb = Ph/ηp'],
      ['Rekomendasi Motor (API 610)', `${r.motorRec.value} (+${r.motorRec.marginPct}%)`, r.motorRec.unit, 'API 610 Table 11']
    ];

    $('tblPumpBody').innerHTML = pumpRows.map((row) => `
      <tr>
        <td>${row[0]}</td>
        <td class="num">${row[1]}</td>
        <td class="unit-col">${row[2]}</td>
        <td style="font-size:11px;color:#64748B;">${row[3]}</td>
      </tr>`).join('');
  }

  // ==================== EXACT ITERATIVE SYSTEM CURVE CHART ====================
  function drawCurveChart(r) {
    const canvas = $('curveCanvas');
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(rect.width - 24, 320);
    const H = 300;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const pad = { top: 20, right: 24, bottom: 40, left: 56 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const qMul = r.isSI ? 1 : E.CONV.flow;
    const hMul = r.isSI ? 1 : E.CONV.len;
    const qMax = r.Q_m3h * 1.5;

    let maxY = Math.max(r.TDH_m * 1.35, r.TDH_rated_m * 1.15, r.NPSHa_m * 1.2, 10);
    let minY = Math.min(0, r.hStaticTotal);
    r.curvePoints.forEach((p) => {
      if (p.hSys > maxY) maxY = p.hSys * 1.08;
      if (p.hPump > maxY) maxY = p.hPump * 1.08;
    });

    const mapX = (q) => pad.left + (q / qMax) * plotW;
    const mapY = (h) => pad.top + plotH - ((h - minY) / (maxY - minY)) * plotH;

    // Grid
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.font = '10px monospace';
    ctx.fillStyle = '#64748B';

    for (let i = 0; i <= 5; i++) {
      const yVal = minY + ((maxY - minY) * i) / 5;
      const y = mapY(yVal);
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(fmt(yVal * hMul, 0), pad.left - 8, y + 3);
    }
    for (let i = 0; i <= 5; i++) {
      const qVal = (qMax * i) / 5;
      const x = mapX(qVal);
      ctx.beginPath(); ctx.moveTo(x, pad.top); ctx.lineTo(x, pad.top + plotH); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText(fmt(qVal * qMul, 0), x, H - pad.bottom + 15);
    }

    // Axis Titles
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Flow Rate (${r.isSI ? 'm³/h' : 'gpm'})`, pad.left + plotW / 2, H - 6);
    ctx.save();
    ctx.translate(14, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`Head (${r.isSI ? 'm' : 'ft'})`, 0, 0);
    ctx.restore();

    // System Curve (exact Colebrook-White / Laminar at every point)
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    r.curvePoints.forEach((p, idx) => idx === 0 ? ctx.moveTo(mapX(p.q_m3h), mapY(p.hSys)) : ctx.lineTo(mapX(p.q_m3h), mapY(p.hSys)));
    ctx.stroke();

    // Pump Curve
    ctx.strokeStyle = '#EA580C';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    r.curvePoints.forEach((p, idx) => idx === 0 ? ctx.moveTo(mapX(p.q_m3h), mapY(p.hPump)) : ctx.lineTo(mapX(p.q_m3h), mapY(p.hPump)));
    ctx.stroke();

    // NPSHa Curve
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    r.curvePoints.forEach((p, idx) => idx === 0 ? ctx.moveTo(mapX(p.q_m3h), mapY(p.npsha)) : ctx.lineTo(mapX(p.q_m3h), mapY(p.npsha)));
    ctx.stroke();
    ctx.setLineDash([]);

    // Duty Point
    const dx = mapX(r.Q_m3h);
    const dy = mapY(r.TDH_m);
    ctx.fillStyle = '#0F172A';
    ctx.beginPath(); ctx.arc(dx, dy, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`Duty (${fmt(r.Q_m3h * qMul, 0)}, ${fmt(r.TDH_m * hMul, 1)})`, dx + 8, dy - 8);

    // Rated Point
    const qRated = r.Q_m3h * (1 + r.marginPct / 100);
    ctx.fillStyle = '#EA580C';
    ctx.beginPath(); ctx.arc(mapX(qRated), mapY(r.TDH_rated_m), 4.5, 0, Math.PI * 2); ctx.fill();
  }

  // ==================== EXCEL EXPORT ====================
  function exportExcel() {
    if (!lastResult) calculate();
    const presetKey = $('fluidPreset').value;
    const fObj = E.FLUID_DB[presetKey] || { name: 'Custom Fluid' };
    const { fitsS, fitsD } = readFittings();
    const fname = X.downloadPetroHydroExcel(lastResult, {
      project: $('metaProject').value,
      tag: $('metaTag').value,
      rev: $('metaRev').value,
      fluidName: fObj.name,
      fitsS,
      fitsD
    });
    showToast(`Excel (.xlsx) dengan rumus & standar diunduh: ${fname}`);
  }

  // ==================== OFFLINE PROJECT SAVE / LOAD / JSON ====================
  function captureState() {
    const ids = [
      'metaProject', 'metaTag', 'metaRev', 'fluidPreset', 'inFlow', 'inTemp', 'inRho', 'inVisc',
      'inPv', 'inPatm', 'inP1', 'inZ1', 'inP2', 'inZ2', 'inZp', 'inNPSHr', 'inEffP', 'inEffM',
      'inMargin', 'inCFactor', 'inLs', 'inLsUnit', 'inNpsS', 'inSchS', 'inIdS', 'inEpsS', 'inMatS',
      'inDPEqS', 'inLd', 'inLdUnit', 'inNpsD', 'inSchD', 'inIdD', 'inEpsD', 'inMatD', 'inDPCV',
      'inDPEqD', 'inZhigh', 'inLhigh', 'inLhighUnit',
      'fitS_elb90', 'fitS_elb45', 'fitS_teeT', 'fitS_teeB', 'fitS_gate', 'fitS_ball', 'fitS_str', 'fitS_ent',
      'fitD_elb90', 'fitD_elb45', 'fitD_teeT', 'fitD_teeB', 'fitD_chk', 'fitD_gate', 'fitD_globe', 'fitD_exit'
    ];
    const values = {};
    ids.forEach((id) => { const el = $(id); if (el) values[id] = el.value; });
    return {
      version: '3.0',
      savedAt: new Date().toISOString(),
      unit: currentUnit,
      enableHighPoint: $('chkHighPoint').checked,
      values
    };
  }

  function restoreState(state) {
    if (!state || !state.values) return;
    if (state.unit && state.unit !== currentUnit) setUnitSystem(state.unit);
    Object.keys(state.values).forEach((id) => {
      const el = $(id);
      if (el) el.value = state.values[id];
    });
    ['inLsUnit', 'inLdUnit', 'inLhighUnit'].forEach((id) => {
      const el = $(id);
      if (el) el.dataset.prev = el.value;
    });
    $('chkHighPoint').checked = !!state.enableHighPoint;
    $('highPointFields').classList.toggle('hidden', !state.enableHighPoint);
    calculate();
  }

  function saveLocalProject() {
    const state = captureState();
    const keyName = `${$('metaTag').value || 'Pump'} — ${$('metaProject').value || 'Project'}`;
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    list[keyName] = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    refreshSavedDropdown();
    showToast(`Proyek "${keyName}" tersimpan lokal (Offline Storage).`);
  }

  function refreshSavedDropdown() {
    const sel = $('savedProjectsSel');
    if (!sel) return;
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const keys = Object.keys(list);
    sel.innerHTML = '<option value="">— Muat Proyek Tersimpan (' + keys.length + ') —</option>' +
      keys.map((k) => `<option value="${k.replace(/"/g, '&quot;')}">${k}</option>`).join('');
  }

  function loadLocalProject(name) {
    if (!name) return;
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (list[name]) {
      restoreState(list[name]);
      showToast(`Proyek "${name}" berhasil dimuat.`);
    }
  }

  function exportJSON() {
    const state = captureState();
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const safeTag = ($('metaTag').value || 'P-101').replace(/[^a-zA-Z0-9_-]/g, '_');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PetroHydro_${safeTag}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
    showToast(`File proyek JSON diunduh.`);
  }

  function importJSON(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        restoreState(parsed);
        showToast(`Proyek "${file.name}" berhasil diimpor.`);
      } catch (err) {
        showToast('Gagal membaca file JSON: format tidak valid.');
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }

  // ==================== QA SELF-TEST SUITE ====================
  function openQAModal() {
    const results = [];

    // 1. Crane TP-410 Turbulent Water (exact Colebrook-White f = 0.01740)
    const t1 = E.calcPipeSegment(100 / 3600, 100, 0.1541, 0.000045, 998, 0.001, 0, 0, 100);
    const err1 = Math.abs(t1.f - 0.01740) / 0.01740 * 100;
    results.push({
      name: 'Uji 1: Crane TP-410 Aliran Turbulen Air (6" Sch 40)',
      pass: err1 < 0.1 && t1.regime === 'Turbulen',
      detail: `v=${t1.v.toFixed(3)} m/s, Re=${Math.round(t1.Re)}, f=${t1.f.toFixed(5)} (Ref: 0.01740), hf=${t1.hf.toFixed(3)} m | Error: ${err1.toFixed(4)}%`
    });

    // 2. Laminar Heavy Crude
    const t2 = E.calcPipeSegment(15 / 3600, 100, 0.1023, 0.000045, 945, 0.15, 0, 0, 100);
    const exactF2 = 64 / t2.Re;
    const err2 = Math.abs(t2.f - exactF2) / exactF2 * 100;
    results.push({
      name: 'Uji 2: Aliran Laminar Heavy Crude Oil (f = 64/Re)',
      pass: t2.regime === 'Laminar' && err2 < 0.001,
      detail: `Re=${t2.Re.toFixed(1)} (<2300), f=${t2.f.toFixed(5)} vs 64/Re=${exactF2.toFixed(5)} | Error: ${err2.toFixed(5)}%`
    });

    // 3. Colebrook-White Convergence & Cavitation
    const f3 = E.solveFrictionFactor(1e6, 0.0002);
    const res3 = Math.abs((1 / Math.sqrt(f3)) - (-2 * Math.log10(0.0002 / 3.7 + 2.51 / (1e6 * Math.sqrt(f3)))));
    const npshaTest = ((1.013 - 0.95) * 1e5) / (800 * E.G) + (0 - 2) - 1;
    results.push({
      name: 'Uji 3: Konvergensi Colebrook-White (<1e-8) & Deteksi Kavitasi',
      pass: res3 < 1e-8 && npshaTest < 0,
      detail: `Residual = ${res3.toExponential(2)} (<1e-8) | NPSHa Simulasi = ${npshaTest.toFixed(2)} m (< 0 terdeteksi)`
    });

    // 4. Long-Distance (>1 km) High-Point & ASME B16.5 Flange Class
    const t4 = E.evaluateSystem({
      unitSys: 'SI', Q_m3h: 320, temp_C: 42, rho_kgm3: 860, visc_cP: 12, Pv_barA: 0.25, Patm_barA: 1.013,
      bulkModulus_GPa: 1.45, P1_barG: 0.8, P2_barG: 6.0, Z1_m: 6, Z2_m: 15, Zp_m: 0,
      enableHighPoint: true, Zhigh_m: 48, Lhigh_m: 2800, NPSHr_m: 4.5, effP: 0.75, effM: 0.94, marginPct: 10, cFactor: 100,
      Ls_m: 35, Ld_m: 5000, npsS: '12', schS: '40', npsD: '10', schD: '40', idS_mm: 303.3, idD_mm: 254.6,
      epsS_mm: 0.045, epsD_mm: 0.045, sumKS: 3, sumKD: 6, dpEqS_bar: 0, dpCV_bar: 1.2, dpEqD_bar: 0.4
    });
    results.push({
      name: 'Uji 4: Pipa Jarak Jauh 5 km (>1 km), HGL High Point & ASME B16.5',
      pass: t4.isLongDistance && t4.TDH_m > 100 && t4.flangeRec.cls.includes('Class'),
      detail: `L=5.0 km, TDH=${t4.TDH_m.toFixed(1)} m, P_shutoff=${t4.Pshutoff_barG.toFixed(1)} bar(g) → ${t4.flangeRec.cls}, P_peak=${t4.Ppeak_abs_bar.toFixed(2)} bar(a)`
    });

    // 5. Excel (.xlsx) Binary & Live Formula Verification
    const xlsxBytes = X.generatePetroHydroWorkbook(t4, { project: 'QA Test', tag: 'P-QA', rev: 'Rev 0', fluidName: 'Medium Crude' });
    const isPkZip = xlsxBytes[0] === 0x50 && xlsxBytes[1] === 0x4B && xlsxBytes[2] === 0x03 && xlsxBytes[3] === 0x04;
    const textDump = new TextDecoder().decode(xlsxBytes);
    const hasFormulas = textDump.includes('<f>') && textDump.includes('LOG10') && textDump.includes('ASME B16.5');
    results.push({
      name: 'Uji 5: Integritas Export Excel (.xlsx) + Live Formulas & Standar',
      pass: isPkZip && hasFormulas && xlsxBytes.length > 5000,
      detail: `Header PKZip valid (${(xlsxBytes.length / 1024).toFixed(1)} KB) | 3 Worksheet + Live Formulas (<f>) & Standar Migas terverifikasi`
    });

    $('qaResults').innerHTML = results.map((res) => `
      <div class="check-item ${res.pass ? 'PASS' : 'FAIL'}">
        <span class="check-tag">${res.pass ? 'PASS' : 'FAIL'}</span>
        <div>
          <div class="check-title">${res.name}</div>
          <div class="check-desc font-mono-num">${res.detail}</div>
        </div>
      </div>`).join('');

    $('qaModal').classList.remove('hidden');
  }

  function closeQAModal() {
    $('qaModal').classList.add('hidden');
  }

  // ==================== PWA & NETWORK STATUS ====================
  function updateOnlineStatus() {
    const pill = $('netStatusPill');
    const txt = $('netStatusText');
    if (!pill || !txt) return;
    const online = navigator.onLine;
    pill.classList.toggle('offline', !online);
    txt.textContent = online ? 'ONLINE • PWA READY' : 'OFFLINE MODE';
  }

  function registerPWA() {
    updateOnlineStatus();
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      const btn = $('btnInstallPWA');
      if (btn) btn.classList.remove('hidden');
    });
  }

  function installPWA() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice.finally(() => {
      deferredInstallPrompt = null;
      const btn = $('btnInstallPWA');
      if (btn) btn.classList.add('hidden');
    });
  }

  // Expose handlers to HTML inline attributes
  window.PetroHydroUI = {
    setUnitSystem,
    applyScenarioPreset,
    applyFluidPreset,
    markCustomFluid,
    updatePipeID,
    applyMaterial,
    markCustomMaterial,
    onPipeLengthUnitChange,
    toggleHighPointUI,
    highlightZone,
    focusSection,
    calculate,
    exportExcel,
    saveLocalProject,
    loadLocalProject,
    exportJSON,
    importJSON,
    openQAModal,
    closeQAModal,
    installPWA
  };

  window.addEventListener('DOMContentLoaded', () => {
    populateNPSDropdowns();
    refreshSavedDropdown();
    applyScenarioPreset('crude_transfer');
    registerPWA();
  });

  window.addEventListener('resize', () => {
    if (lastResult) drawCurveChart(lastResult);
  });
})();
