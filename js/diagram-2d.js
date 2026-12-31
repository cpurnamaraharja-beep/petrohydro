/**
 * ============================================================================
 * PETROHYDRO v3.2 — DYNAMIC 2D HYDRAULIC ELEVATION & HGL PROFILE RENDERER
 * Renders an accurate, scaled 2D engineering side-elevation diagram showing:
 *   - Source Vessel Liquid Level (Z1) & Pressure (P1)
 *   - Pump Datum Centerline (Zp) & Suction/Discharge Nozzles
 *   - Optional Intermediate High Point Crest (Z_high at L_high)
 *   - Destination Vessel Level (Z2) & Pressure (P2) — supports BOTH Uphill (Z2 > Z1)
 *     and Downhill / Gravity-Assisted (Z1 > Z2) profiles!
 *   - Hydraulic Grade Line (HGL = Elevation + Pressure Head) across the entire route
 *   - Actual Length (L_act), Equivalent Length (L_eq), Static ΔZ, TDH, NPSHa callouts
 * Exports crisp PNG bytes (Uint8Array) for embedding directly into Excel (.xlsx).
 * ============================================================================
 */
(function (global) {
  'use strict';

  const G = 9.80665;

  function fmt(v, d = 1) {
    return Number.isFinite(v) ? v.toFixed(d) : '0.0';
  }

  function formatLen(m, isSI, CONV) {
    if (isSI) return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
    const ft = m * CONV.len;
    return ft >= 5280 ? `${(ft / 5280).toFixed(2)} mi` : `${Math.round(ft)} ft`;
  }

  /**
   * Draw 2D Elevation Profile & Hydraulic Grade Line (HGL) onto a Canvas 2D context.
   * Works both for live interactive UI canvas and high-res offscreen PNG for Excel export.
   */
  function drawElevationProfile2D(canvas, r, meta) {
    if (!canvas || !r) return;
    const E = global.PetroHydroEngine;
    const CONV = (E && E.CONV) || { len: 3.2808399, press: 14.5037738, flow: 4.4028675 };

    const isSI = r.isSI !== false;
    const lMul = isSI ? 1 : CONV.len;
    const pMul = isSI ? 1 : CONV.press;
    const lU = isSI ? 'm' : 'ft';
    const pgU = isSI ? 'bar(g)' : 'psig';

    const W = canvas.width;
    const H = canvas.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    // Background & Border
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // Header bar (for crisp standalone / Excel presentation)
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, W, 38);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    const tag = (meta && meta.tag) || 'P-101A/B';
    const prj = (meta && meta.project) || 'PetroHydro';
    const slopeType = r.Z2_m > r.Z1_m ? 'UPHILL (Z2 > Z1)' : (r.Z2_m < r.Z1_m ? 'DOWNHILL / GRAVITY ASSIST (Z1 > Z2)' : 'FLAT (Z1 = Z2)');
    ctx.fillText(`2D HYDRAULIC ELEVATION PROFILE & HGL — ${tag} (${prj})`, 14, 24);
    ctx.fillStyle = '#FB923C';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(slopeType, W - 14, 24);

    // Plot area
    const pad = { top: 64, right: 64, bottom: 72, left: 74 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    // Key physical elevations (m)
    const Z1 = r.Z1_m;
    const Zp = r.Zp_m;
    const Z2 = r.Z2_m;
    const hasHP = !!r.hasHighPoint;
    const Zhp = hasHP ? r.Zhigh_m : (Zp + Z2) / 2;

    // Hydraulic Grade Line (HGL = Z + P_gauge / (rho*g)) in meters
    const rhoG = r.rho_kgm3 * G;
    const hgl1 = Z1 + (r.P1_barG * 1e5) / rhoG;
    const hglSuc = Zp + (r.Psuc_barG * 1e5) / rhoG;
    const hglDis = Zp + (r.Pdis_barG * 1e5) / rhoG;
    const hgl2 = Z2 + (r.P2_barG * 1e5) / rhoG;
    const hglPeak = hasHP ? (Zhp + (r.Ppeak_barG * 1e5) / rhoG) : (hglDis + hgl2) / 2;

    // Elevation Y-axis range (show true relative elevations + HGL nicely scaled)
    const allElevs = [Z1, Zp, Z2, 0];
    if (hasHP) allElevs.push(Zhp);
    const allHgls = [hgl1, hglSuc, hglDis, hgl2];
    if (hasHP) allHgls.push(hglPeak);

    // Combine pipe elevation range with clamped HGL range so pipe elevation stays clearly legible
    const minElev = Math.min(...allElevs, ...allHgls);
    const maxElev = Math.max(...allElevs);
    const maxHgl = Math.max(...allHgls);
    const yMin = Math.floor(minElev - Math.max((maxElev - minElev) * 0.25, 5));
    const yMax = Math.ceil(Math.max(maxElev + Math.max((maxElev - minElev) * 0.35, 10), maxHgl * 1.08));
    const ySpan = Math.max(yMax - yMin, 10);

    const mapY = (z) => pad.top + plotH - ((z - yMin) / ySpan) * plotH;

    // Horizontal X positions along schematic route
    const xTank1 = pad.left + plotW * 0.08;
    const xPump  = pad.left + plotW * 0.30;
    const xPeak  = pad.left + plotW * (0.30 + 0.62 * (hasHP ? Math.min(Math.max(r.fracToPeak || 0.5, 0.2), 0.8) : 0.5));
    const xTank2 = pad.left + plotW * 0.92;

    // Grid & Y-axis ticks
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.font = '11px monospace';
    ctx.fillStyle = '#64748B';
    for (let i = 0; i <= 5; i++) {
      const zVal = yMin + (ySpan * i) / 5;
      const y = mapY(zVal);
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(`${fmt(zVal * lMul, 0)} ${lU}`, pad.left - 8, y + 4);
    }

    // Ground / Pump Datum Line (Zp)
    const yZp = mapY(Zp);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(pad.left, yZp); ctx.lineTo(W - pad.right, yZp); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`DATUM Zp = ${fmt(Zp * lMul, 1)} ${lU}`, pad.left + 6, yZp - 5);

    // Terrain / Ground fill under pipe profile
    const yZ1 = mapY(Z1);
    const yZ2 = mapY(Z2);
    const yZhp = mapY(Zhp);
    const yBottom = pad.top + plotH;

    ctx.fillStyle = 'rgba(203, 213, 225, 0.28)';
    ctx.beginPath();
    ctx.moveTo(xTank1, yBottom);
    ctx.lineTo(xTank1, yZ1);
    ctx.lineTo(xPump, yZp);
    if (hasHP) ctx.lineTo(xPeak, yZhp);
    ctx.lineTo(xTank2, yZ2);
    ctx.lineTo(xTank2, yBottom);
    ctx.closePath();
    ctx.fill();

    // Draw Hydraulic Grade Line (HGL) — dashed Sky Blue
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.moveTo(xTank1, mapY(hgl1));
    ctx.lineTo(xPump - 4, mapY(hglSuc));
    ctx.lineTo(xPump + 4, mapY(hglDis));
    if (hasHP) ctx.lineTo(xPeak, mapY(hglPeak));
    ctx.lineTo(xTank2, mapY(hgl2));
    ctx.stroke();
    ctx.setLineDash([]);

    // HGL label near pump discharge peak
    ctx.fillStyle = '#0369A1';
    ctx.font = 'bold 10.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`HGL (TDH = ${fmt(r.TDH_m * lMul, 1)} ${lU})`, xPump + 12, Math.max(pad.top + 12, mapY(hglDis) - 8));

    // Draw Pipe Profile (Suction = Blue, Discharge = Migas Orange)
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0284C7';
    ctx.beginPath();
    ctx.moveTo(xTank1 + 22, yZ1);
    ctx.lineTo(xTank1 + 42, yZ1);
    ctx.lineTo(xTank1 + 42, yZp);
    ctx.lineTo(xPump - 16, yZp);
    ctx.stroke();

    ctx.strokeStyle = '#EA580C';
    ctx.beginPath();
    ctx.moveTo(xPump, yZp - 16);
    if (hasHP) {
      ctx.lineTo(xPeak, yZhp);
      ctx.lineTo(xTank2 - 24, yZ2);
    } else {
      ctx.lineTo(xPump + 30, yZp - 16);
      ctx.lineTo(xTank2 - 24, yZ2);
    }
    ctx.stroke();

    // Draw Suction Tank [1]
    const drawVessel = (cx, cy, label, zVal, pVal, accent) => {
      const vw = 46, vh = 56;
      const topY = cy - 20;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx - vw / 2, topY, vw, vh, 6) : ctx.rect(cx - vw / 2, topY, vw, vh);
      ctx.fill();
      ctx.stroke();
      // Liquid fill at exact cy level
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(cx - vw / 2 + 2, cy, vw - 4, (topY + vh) - cy - 2);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - vw / 2 + 2, cy); ctx.lineTo(cx + vw / 2 - 2, cy); ctx.stroke();

      // Callout above vessel
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, topY - 22);
      ctx.font = '10.5px monospace';
      ctx.fillStyle = '#0369A1';
      ctx.fillText(`Z=${fmt(zVal * lMul, 1)}${lU} | P=${fmt(pVal * pMul, 2)}${pgU}`, cx, topY - 8);
    };

    drawVessel(xTank1, yZ1, '[1] SUMBER (SUCTION)', Z1, r.P1_barG, '#0284C7');
    drawVessel(xTank2, yZ2, '[5] TUJUAN (DISCHARGE)', Z2, r.P2_barG, '#EA580C');

    // Draw Pump [3] at (xPump, yZp)
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(xPump, yZp, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#EA580C';
    ctx.beginPath(); ctx.arc(xPump, yZp, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 10.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`[3] ${tag}`, xPump, yZp + 30);
    ctx.font = '10px monospace';
    ctx.fillStyle = '#475569';
    ctx.fillText(`NPSHa=${fmt(r.NPSHa_m * lMul, 1)}${lU}`, xPump, yZp + 43);

    // Draw High Point Crest Marker if enabled
    if (hasHP) {
      ctx.fillStyle = r.isSlackLine ? '#E11D48' : '#EA580C';
      ctx.beginPath(); ctx.arc(xPeak, yZhp, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#9A3412';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`HIGH POINT Z=${fmt(Zhp * lMul, 1)}${lU}`, xPeak, yZhp - 22);
      ctx.font = '10px monospace';
      ctx.fillText(`@ ${formatLen(r.Lhigh_m, isSI, CONV)} | P_peak=${fmt(r.Ppeak_abs_bar * pMul, 2)} ${isSI ? 'bar(a)' : 'psia'}`, xPeak, yZhp - 9);
    }

    // Draw Static ΔZ vertical dimension arrow on right edge
    const xDim = W - pad.right + 18;
    ctx.strokeStyle = '#EA580C';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(xDim, yZ1); ctx.lineTo(xDim, yZ2); ctx.stroke();
    ctx.fillStyle = '#EA580C';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    const dzVal = (Z2 - Z1) * lMul;
    ctx.fillText(`ΔZ`, xDim, (yZ1 + yZ2) / 2 - 4);
    ctx.fillText(`${dzVal >= 0 ? '+' : ''}${fmt(dzVal, 1)}${lU}`, xDim, (yZ1 + yZ2) / 2 + 8);

    // Bottom Summary Strip (Actual Length vs Equivalent Length & Legend)
    const yFoot = H - 30;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, H - 48, W, 48);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, H - 48); ctx.lineTo(W, H - 48); ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    const sucTxt = `SUCTION: L_act=${formatLen(r.suc.L_actual_m, isSI, CONV)}, L_eq=+${formatLen(r.suc.L_eq_fittings_m, isSI, CONV)} (Tot=${formatLen(r.suc.L_total_eq_m, isSI, CONV)})`;
    const disTxt = `DISCHARGE: L_act=${formatLen(r.dis.L_actual_m, isSI, CONV)}, L_eq=+${formatLen(r.dis.L_eq_fittings_m, isSI, CONV)} (Tot=${formatLen(r.dis.L_total_eq_m, isSI, CONV)})`;
    ctx.fillText(sucTxt, 14, yFoot - 2);
    ctx.fillStyle = '#0369A1';
    ctx.fillText(disTxt, 14, yFoot + 14);

    // Legend on bottom right
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0284C7';
    ctx.font = 'bold 10.5px sans-serif';
    ctx.fillText('--- HGL (Total Pressure+Elev Head)   |   ━━ Suction Pipe   |   ━━ Discharge Pipe', W - 14, yFoot + 6);
  }

  /**
   * Render an offscreen 1040x440 PNG Uint8Array for embedding directly inside Excel (.xlsx)
   */
  function renderElevationPngBytes(r, meta) {
    if (typeof document === 'undefined') return null;
    const off = document.createElement('canvas');
    off.width = 1040;
    off.height = 440;
    drawElevationProfile2D(off, r, meta);
    const dataUrl = off.toDataURL('image/png');
    const b64 = dataUrl.split(',')[1];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  const PetroHydroDiagram = {
    drawElevationProfile2D,
    renderElevationPngBytes
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PetroHydroDiagram;
  } else {
    global.PetroHydroDiagram = PetroHydroDiagram;
  }
})(typeof window !== 'undefined' ? window : globalThis);
