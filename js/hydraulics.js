/**
 * ============================================================================
 * PETROHYDRO v3.0 — OIL & GAS PUMP & PIPING HYDRAULIC ENGINE
 * Standards:
 *   - API 610 (12th Ed.) Centrifugal Pumps for Petroleum, Petrochemical & Gas
 *   - ASME B36.10M / B36.19M Welded and Seamless Wrought Steel Pipe
 *   - ASME B31.4 Pipeline Transportation Systems for Liquids (> 1 km / Surge)
 *   - ASME B16.5 Pipe Flanges and Flanged Fittings (Class 150# - 2500#)
 *   - API RP 14E Erosional Velocity & Offshore Production Piping Systems
 *   - Crane TP-410 Flow of Fluids Through Valves, Fittings, and Pipe
 *   - HI 9.6.1 Rotodynamic Pumps Guideline for NPSH Margin
 * ============================================================================
 */

(function (global) {
  'use strict';

  const G = 9.80665; // Standard gravity (m/s^2)

  // ASME B36.10M / B36.19M Pipe Dimensions Database (mm)
  const PIPE_DB = {
    '1':   { od: 33.4,  wt: { '10S': 2.77, '40': 3.38,  '80': 4.55,  '160': 6.35,  'XXS': 9.09  } },
    '1.5': { od: 48.3,  wt: { '10S': 2.77, '40': 3.68,  '80': 5.08,  '160': 7.14,  'XXS': 10.15 } },
    '2':   { od: 60.3,  wt: { '10S': 2.77, '40': 3.91,  '80': 5.54,  '160': 8.74,  'XXS': 11.07 } },
    '3':   { od: 88.9,  wt: { '10S': 3.05, '40': 5.49,  '80': 7.62,  '160': 11.13, 'XXS': 15.24 } },
    '4':   { od: 114.3, wt: { '10S': 3.05, '40': 6.02,  '80': 8.56,  '160': 13.49, 'XXS': 17.12 } },
    '6':   { od: 168.3, wt: { '10S': 3.40, '40': 7.11,  '80': 10.97, '160': 18.26, 'XXS': 21.95 } },
    '8':   { od: 219.1, wt: { '10S': 3.76, '40': 8.18,  '80': 12.70, '160': 23.01, 'XXS': 22.23 } },
    '10':  { od: 273.1, wt: { '10S': 4.19, '40': 9.27,  '80': 15.09, '160': 28.58, 'XXS': 25.40 } },
    '12':  { od: 323.9, wt: { '10S': 4.57, '40': 10.31, '80': 17.48, '160': 33.32, 'XXS': 25.40 } },
    '14':  { od: 355.6, wt: { '10S': 4.78, '40': 11.13, '80': 19.05, '160': 35.71, 'XXS': 25.40 } },
    '16':  { od: 406.4, wt: { '10S': 4.78, '40': 12.70, '80': 21.44, '160': 40.49, 'XXS': 25.40 } },
    '18':  { od: 457.0, wt: { '10S': 4.78, '40': 14.27, '80': 23.83, '160': 45.24, 'XXS': 25.40 } },
    '20':  { od: 508.0, wt: { '10S': 5.54, '40': 15.09, '80': 26.19, '160': 50.01, 'XXS': 25.40 } },
    '24':  { od: 610.0, wt: { '10S': 6.35, '40': 17.48, '80': 30.96, '160': 59.54, 'XXS': 25.40 } },
    '30':  { od: 762.0, wt: { '10S': 7.92, '40': 15.88, '80': 25.40, '160': 31.75, 'XXS': 31.75 } },
    '36':  { od: 914.0, wt: { '10S': 7.92, '40': 19.05, '80': 28.58, '160': 38.10, 'XXS': 38.10 } }
  };

  // Oil & Gas Fluid Presets (SI: rho kg/m3, visc cP, pv bar(a), bulkModulus GPa for surge)
  const FLUID_DB = {
    light_crude:    { name: 'Light Crude Oil (38° API)',  rho: 835,  visc: 4.5,   pv: 0.45,  K_GPa: 1.35, color: '#92400E' },
    medium_crude:   { name: 'Medium Crude Oil (28° API)', rho: 860,  visc: 12.0,  pv: 0.25,  K_GPa: 1.45, color: '#78350F' },
    heavy_crude:    { name: 'Heavy Crude Oil (18° API)',  rho: 945,  visc: 120.0, pv: 0.08,  K_GPa: 1.60, color: '#451A03' },
    diesel:         { name: 'Diesel / Solar (HSD)',       rho: 840,  visc: 3.2,   pv: 0.02,  K_GPa: 1.40, color: '#D97706' },
    condensate:     { name: 'Condensate (Light HC)',      rho: 710,  visc: 0.55,  pv: 0.85,  K_GPa: 1.05, color: '#F59E0B' },
    naphtha:        { name: 'Naphtha',                    rho: 740,  visc: 0.65,  pv: 0.60,  K_GPa: 1.10, color: '#EAB308' },
    produced_water: { name: 'Produced Water (Saline)',    rho: 1030, visc: 0.95,  pv: 0.07,  K_GPa: 2.25, color: '#0284C7' },
    fresh_water:    { name: 'Fresh Water (20°C)',         rho: 998,  visc: 1.00,  pv: 0.023, K_GPa: 2.15, color: '#0EA5E9' },
    meg50:          { name: 'MEG 50% Solution',           rho: 1065, visc: 3.8,   pv: 0.02,  K_GPa: 2.40, color: '#0D9488' }
  };

  // Crane TP-410 Standard K-Factors
  const K_FACTORS = {
    elb90: 0.30,
    elb45: 0.16,
    teeT:  0.20,
    teeB:  1.00,
    gate:  0.15,
    ball:  0.05,
    str:   1.50,
    ent:   0.50,
    chk:   2.00,
    globe: 6.00,
    exit:  1.00
  };

  // Standard IEC (kW) & NEMA (HP) Motor Ratings
  const IEC_MOTORS_KW = [
    0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90,
    110, 132, 160, 200, 250, 315, 355, 400, 450, 500, 560, 630, 710, 800, 900, 1000,
    1250, 1600, 2000, 2500, 3150, 4000, 5000
  ];
  const NEMA_MOTORS_HP = [
    1, 1.5, 2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200,
    250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1250, 1500, 2000, 2500,
    3000, 4000, 5000
  ];

  // ASME B16.5 Group 1.1 (ASTM A105 Carbon Steel) Max Working Pressure at ~38°C (bar g)
  const ASME_FLANGE_CLASSES = [
    { cls: 'Class 150#',  maxBarG: 19.6 },
    { cls: 'Class 300#',  maxBarG: 51.1 },
    { cls: 'Class 600#',  maxBarG: 102.1 },
    { cls: 'Class 900#',  maxBarG: 153.2 },
    { cls: 'Class 1500#', maxBarG: 255.3 },
    { cls: 'Class 2500#', maxBarG: 425.5 }
  ];

  // Unit Conversion Factors (SI -> US Oilfield)
  const CONV = {
    flow:  4.4028675,   // m3/h -> gpm
    len:   3.2808399,   // m -> ft
    kmMi:  0.62137119,  // km -> miles
    dia:   0.03937008,  // mm -> in
    press: 14.5037738,  // bar -> psi
    rho:   0.06242796,  // kg/m3 -> lb/ft3
    vel:   3.2808399,   // m/s -> ft/s
    power: 1.34102209,  // kW -> HP
    dp100: 4.4207504    // bar/100m -> psi/100ft  (14.5037738 / 3.2808399)
  };

  /**
   * Solve Darcy friction factor (f) using Laminar (64/Re) or Colebrook-White
   * via Newton-Raphson iteration from Haaland initial guess (tol < 1e-10).
   */
  function solveFrictionFactor(Re, relRoughness) {
    if (Re <= 0) return 0;
    if (Re < 2300) {
      return 64 / Re;
    }
    const term = Math.pow(relRoughness / 3.7, 1.11) + (6.9 / Re);
    let invSqrtF = -1.8 * Math.log10(Math.max(term, 1e-15));
    const ln10 = Math.LN10;
    for (let i = 0; i < 30; i++) {
      const A = relRoughness / 3.7 + (2.51 * invSqrtF) / Re;
      const g = invSqrtF + 2 * Math.log10(A);
      const dg = 1 + (2 / ln10) * (2.51 / Re) / A;
      const delta = g / dg;
      invSqrtF -= delta;
      if (Math.abs(delta) < 1e-10) break;
    }
    return 1 / (invSqrtF * invSqrtF);
  }

  /**
   * Compute single pipe segment hydraulics in base SI units.
   */
  function calcPipeSegment(Q_m3s, L_m, ID_m, eps_m, rho_kgm3, visc_Pas, sumK, dpExtra_Pa, cFactor) {
    const area = (Math.PI * ID_m * ID_m) / 4;
    const v = Q_m3s / area;
    const Re = (rho_kgm3 * v * ID_m) / Math.max(visc_Pas, 1e-9);
    const regime = Re < 2300 ? 'Laminar' : (Re < 4000 ? 'Transisi' : 'Turbulen');
    const relRough = eps_m / ID_m;
    const f = solveFrictionFactor(Re, relRough);

    const vHead = (v * v) / (2 * G);
    const hf = f * (L_m / ID_m) * vHead;
    const hm = sumK * vHead;
    const hExtra = dpExtra_Pa / (rho_kgm3 * G);
    const hTotal = hf + hm + hExtra;

    // Crane TP-410 Equivalent Length of Fittings & Valves: Leq = (sumK * ID) / f
    const L_actual_m = L_m;
    const L_eq_fittings_m = f > 0 ? (sumK * ID_m) / f : 0;
    const L_total_eq_m = L_actual_m + L_eq_fittings_m;
    const eqRatioPct = L_actual_m > 0 ? (L_eq_fittings_m / L_actual_m) * 100 : 0;

    const dpFric_Pa = hf * rho_kgm3 * G;
    const dpMinor_Pa = hm * rho_kgm3 * G;
    const dpTotal_Pa = hTotal * rho_kgm3 * G;
    const dpPer100m_bar = L_m > 0 ? ((dpFric_Pa / 1e5) / L_m) * 100 : 0;

    // API RP 14E Erosional Velocity: Ve (ft/s) = C / sqrt(rho lb/ft3)
    const rho_lbft3 = rho_kgm3 * CONV.rho;
    const ve_fts = cFactor / Math.sqrt(Math.max(rho_lbft3, 0.01));
    const ve_ms = ve_fts / CONV.vel;

    return {
      area, v, Re, regime, relRough, f, vHead,
      L_actual_m, L_eq_fittings_m, L_total_eq_m, eqRatioPct,
      hf, hm, hExtra, hTotal,
      dpFric_bar: dpFric_Pa / 1e5,
      dpMinor_bar: dpMinor_Pa / 1e5,
      dpTotal_bar: dpTotal_Pa / 1e5,
      dpPer100m_bar,
      ve_ms
    };
  }

  /**
   * API 610 Table 11 Motor Sizing Recommendation
   */
  function recommendMotor(brakePower_kW, unitSys) {
    let factor = 1.10;
    if (brakePower_kW < 22) factor = 1.25;
    else if (brakePower_kW <= 55) factor = 1.15;
    const req_kW = brakePower_kW * factor;

    if (unitSys === 'SI') {
      const rec = IEC_MOTORS_KW.find(m => m >= req_kW) || Math.ceil(req_kW / 250) * 250;
      return { value: rec, unit: 'kW', factor, req_kW, marginPct: Math.round((factor - 1) * 100) };
    } else {
      const req_HP = req_kW * CONV.power;
      const rec = NEMA_MOTORS_HP.find(m => m >= req_HP) || Math.ceil(req_HP / 250) * 250;
      return { value: rec, unit: 'HP', factor, req_kW, marginPct: Math.round((factor - 1) * 100) };
    }
  }

  /**
   * ASME B16.5 Flange Class Recommendation (Group 1.1 Carbon Steel A105)
   * Derates slightly if temperature > 38°C (~0.5% per 10°C above 38°C up to 200°C).
   */
  function recommendFlangeClass(designPress_barG, temp_C) {
    const derate = temp_C > 38 ? Math.max(0.75, 1 - ((temp_C - 38) * 0.0012)) : 1.0;
    for (let i = 0; i < ASME_FLANGE_CLASSES.length; i++) {
      const c = ASME_FLANGE_CLASSES[i];
      if (designPress_barG <= c.maxBarG * derate) {
        return { cls: c.cls, ratingBarG: +(c.maxBarG * derate).toFixed(1) };
      }
    }
    return { cls: '> Class 2500# (Special)', ratingBarG: 425.5 };
  }

  /**
   * Estimate Joukowsky Water Hammer / Surge Pressure (ASME B31.4)
   * For steel pipe (E = 207 GPa), simplified wave speed a ≈ 1000-1200 m/s
   * a = sqrt( (K / rho) / (1 + (K/E)*(D/t)) )
   */
  function calcSurgeEstimate(rho_kgm3, v_ms, id_mm, wt_mm, K_GPa) {
    const K_Pa = (K_GPa || 1.45) * 1e9;
    const E_steel = 207e9; // Pa
    const ratioDt = id_mm / Math.max(wt_mm || 7.11, 2.0);
    const waveSpeed_ms = Math.sqrt((K_Pa / rho_kgm3) / (1 + (K_Pa / E_steel) * ratioDt));
    const dpSurge_bar = (rho_kgm3 * waveSpeed_ms * v_ms) / 1e5;
    return { waveSpeed_ms, dpSurge_bar };
  }

  /**
   * Full Hydraulic System Calculation (All inputs passed in SI base units)
   */
  function evaluateSystem(inp) {
    const Q_m3s = inp.Q_m3h / 3600;
    const visc_Pas = inp.visc_cP * 1e-3;
    const dpEqS_Pa = inp.dpEqS_bar * 1e5;
    const dpCV_Pa = inp.dpCV_bar * 1e5;
    const dpEqD_Pa = inp.dpEqD_bar * 1e5;

    // 1. Suction & Discharge segments (Normal Flow)
    const suc = calcPipeSegment(Q_m3s, inp.Ls_m, inp.idS_mm / 1000, inp.epsS_mm / 1000, inp.rho_kgm3, visc_Pas, inp.sumKS, dpEqS_Pa, inp.cFactor);
    const dis = calcPipeSegment(Q_m3s, inp.Ld_m, inp.idD_mm / 1000, inp.epsD_mm / 1000, inp.rho_kgm3, visc_Pas, inp.sumKD, dpCV_Pa + dpEqD_Pa, inp.cFactor);

    // 2. Static & Dynamic Heads (Destination)
    const hStaticElev = inp.Z2_m - inp.Z1_m;
    const hStaticPress = ((inp.P2_barG - inp.P1_barG) * 1e5) / (inp.rho_kgm3 * G);
    const hStaticTotal = hStaticElev + hStaticPress;
    const hDynamicTotal = suc.hTotal + dis.hTotal;
    let TDH_dest_m = hStaticTotal + hDynamicTotal;

    // 3. Long-Distance Intermediate High Point / HGL Check (ASME B31.4)
    const hasHighPoint = !!inp.enableHighPoint && inp.Zhigh_m > Math.max(inp.Z1_m, inp.Z2_m);
    const Lhigh_m = Math.min(Math.max(inp.Lhigh_m || (inp.Ld_m * 0.5), 1), inp.Ld_m);
    const fracToPeak = inp.Ld_m > 0 ? Lhigh_m / inp.Ld_m : 0.5;

    // Friction loss from pump discharge to high point
    const hLossToPeak_m = dis.hf * fracToPeak + dis.hm * fracToPeak + dis.hExtra;
    // Minimum TDH required just to clear High Point with >= Pv + 0.5 bar safety margin
    const minPeakPress_barG = Math.max(inp.Pv_barA - inp.Patm_barA + 0.5, 0.2);
    const hPeakStatic_m = (inp.Zhigh_m - inp.Z1_m) + ((minPeakPress_barG - inp.P1_barG) * 1e5) / (inp.rho_kgm3 * G);
    const TDH_peak_req_m = hPeakStatic_m + suc.hTotal + hLossToPeak_m;

    // Governing TDH (must satisfy destination AND clear high point if enabled)
    const highPointGoverns = hasHighPoint && TDH_peak_req_m > TDH_dest_m;
    const TDH_m = highPointGoverns ? TDH_peak_req_m : TDH_dest_m;

    // Actual pressure at High Point when pump delivers TDH_m
    const P1_abs_Pa = (inp.P1_barG + inp.Patm_barA) * 1e5;
    const Psuc_abs_Pa = P1_abs_Pa + inp.rho_kgm3 * G * (inp.Z1_m - inp.Zp_m) - suc.hTotal * inp.rho_kgm3 * G;
    const Psuc_barG = (Psuc_abs_Pa / 1e5) - inp.Patm_barA;
    const dpPump_bar = (TDH_m * inp.rho_kgm3 * G) / 1e5;
    const Pdis_barG = Psuc_barG + dpPump_bar;
    const Pdis_abs_Pa = (Pdis_barG + inp.Patm_barA) * 1e5;

    // Pressure at High Point (bar abs)
    const Ppeak_abs_Pa = Pdis_abs_Pa - inp.rho_kgm3 * G * (inp.Zhigh_m - inp.Zp_m) - hLossToPeak_m * inp.rho_kgm3 * G;
    const Ppeak_abs_bar = Ppeak_abs_Pa / 1e5;
    const Ppeak_barG = Ppeak_abs_bar - inp.Patm_barA;
    const isSlackLine = hasHighPoint && (Ppeak_abs_bar <= inp.Pv_barA + 0.1);

    // 4. Rated Flow Point (with API 610 Flow Margin)
    const Q_rated_m3s = Q_m3s * (1 + inp.marginPct / 100);
    const sucR = calcPipeSegment(Q_rated_m3s, inp.Ls_m, inp.idS_mm / 1000, inp.epsS_mm / 1000, inp.rho_kgm3, visc_Pas, inp.sumKS, dpEqS_Pa, inp.cFactor);
    const disR = calcPipeSegment(Q_rated_m3s, inp.Ld_m, inp.idD_mm / 1000, inp.epsD_mm / 1000, inp.rho_kgm3, visc_Pas, inp.sumKD, dpCV_Pa + dpEqD_Pa, inp.cFactor);
    const TDH_rated_dest_m = hStaticTotal + sucR.hTotal + disR.hTotal;
    const hLossToPeakR_m = disR.hf * fracToPeak + disR.hm * fracToPeak + disR.hExtra;
    const TDH_rated_peak_m = hPeakStatic_m + sucR.hTotal + hLossToPeakR_m;
    const TDH_rated_m = (hasHighPoint && TDH_rated_peak_m > TDH_rated_dest_m) ? TDH_rated_peak_m : TDH_rated_dest_m;

    // 5. Pump Shut-off Pressure (Dead-Head) & ASME B16.5 Flange Rating
    // Typical API 610 centrifugal head rise to shut-off ≈ 1.22 × TDH_rated
    const TDH_shutoff_m = Math.max(TDH_rated_m * 1.22, hStaticTotal + 5);
    // Max static suction pressure (at zero flow, no suction friction loss)
    const Psuc_max_barG = inp.P1_barG + (inp.rho_kgm3 * G * (inp.Z1_m - inp.Zp_m)) / 1e5;
    const Pshutoff_barG = Psuc_max_barG + (TDH_shutoff_m * inp.rho_kgm3 * G) / 1e5;
    const flangeRec = recommendFlangeClass(Pshutoff_barG, inp.temp_C);

    // 6. Surge / Water Hammer Estimate (ASME B31.4)
    const pipeD = PIPE_DB[inp.npsD];
    const wtD_mm = pipeD ? (pipeD.wt[inp.schD] || pipeD.wt['40']) : 7.11;
    const surge = calcSurgeEstimate(inp.rho_kgm3, dis.v, inp.idD_mm, wtD_mm, inp.bulkModulus_GPa);
    const Psurge_peak_barG = Pdis_barG + surge.dpSurge_bar;

    // 7. NPSHa (m)
    const NPSHa_m = ((P1_abs_Pa - inp.Pv_barA * 1e5) / (inp.rho_kgm3 * G)) + (inp.Z1_m - inp.Zp_m) - suc.hTotal;
    const NPSH_margin_m = NPSHa_m - inp.NPSHr_m;

    // 8. Power (kW) & Motor Sizing (API 610 Table 11)
    const hydPower_kW = (inp.rho_kgm3 * G * Q_m3s * Math.max(TDH_m, 0)) / 1000;
    const brakePower_kW = hydPower_kW / inp.effP;
    const elecPower_kW = brakePower_kW / inp.effM;
    const motorRec = recommendMotor(brakePower_kW, inp.unitSys || 'SI');

    // Rated Brake Power (for reference)
    const hydPowerRated_kW = (inp.rho_kgm3 * G * Q_rated_m3s * Math.max(TDH_rated_m, 0)) / 1000;
    const brakePowerRated_kW = hydPowerRated_kW / inp.effP;

    // 9. Exact Iterative System Curve (0% to 150% flow in 15 steps)
    const curvePoints = [];
    const hShutoffCurve = Math.max(TDH_m * 1.22, hStaticTotal + 8);
    const aPump = (hShutoffCurve - TDH_m) / Math.max(inp.Q_m3h * inp.Q_m3h, 1e-6);

    for (let i = 0; i <= 15; i++) {
      const pct = i * 10; // 0, 10, ..., 150%
      const q_m3h = (inp.Q_m3h * pct) / 100;
      const q_m3s = q_m3h / 3600;
      let hSys, npsha_pt;
      if (q_m3s <= 1e-9) {
        hSys = hasHighPoint ? Math.max(hStaticTotal, hPeakStatic_m) : hStaticTotal;
        npsha_pt = ((P1_abs_Pa - inp.Pv_barA * 1e5) / (inp.rho_kgm3 * G)) + (inp.Z1_m - inp.Zp_m);
      } else {
        const sPt = calcPipeSegment(q_m3s, inp.Ls_m, inp.idS_mm / 1000, inp.epsS_mm / 1000, inp.rho_kgm3, visc_Pas, inp.sumKS, dpEqS_Pa, inp.cFactor);
        const dPt = calcPipeSegment(q_m3s, inp.Ld_m, inp.idD_mm / 1000, inp.epsD_mm / 1000, inp.rho_kgm3, visc_Pas, inp.sumKD, dpCV_Pa + dpEqD_Pa, inp.cFactor);
        const hDestPt = hStaticTotal + sPt.hTotal + dPt.hTotal;
        const hPeakPt = hPeakStatic_m + sPt.hTotal + dPt.hf * fracToPeak + dPt.hm * fracToPeak + dPt.hExtra;
        hSys = (hasHighPoint && hPeakPt > hDestPt) ? hPeakPt : hDestPt;
        npsha_pt = ((P1_abs_Pa - inp.Pv_barA * 1e5) / (inp.rho_kgm3 * G)) + (inp.Z1_m - inp.Zp_m) - sPt.hTotal;
      }
      const hPump = Math.max(hShutoffCurve - aPump * q_m3h * q_m3h, 0);
      curvePoints.push({ pct, q_m3h, hSys, hPump, npsha: Math.max(npsha_pt, 0) });
    }

    return {
      ...inp,
      Q_m3s,
      suc, dis,
      hStaticElev, hStaticPress, hStaticTotal, hDynamicTotal,
      TDH_dest_m, TDH_peak_req_m, TDH_m, TDH_rated_m, TDH_shutoff_m,
      hasHighPoint, Lhigh_m, fracToPeak, highPointGoverns,
      Ppeak_abs_bar, Ppeak_barG, isSlackLine,
      Psuc_barG, Psuc_abs_bar: Psuc_abs_Pa / 1e5, Psuc_max_barG,
      Pdis_barG, dpPump_bar, Pshutoff_barG, flangeRec,
      surge, Psurge_peak_barG,
      NPSHa_m, NPSH_margin_m,
      hydPower_kW, brakePower_kW, elecPower_kW,
      hydPowerRated_kW, brakePowerRated_kW,
      motorRec,
      curvePoints,
      isLongDistance: inp.Ld_m >= 1000
    };
  }

  const PetroHydroEngine = {
    G,
    PIPE_DB,
    FLUID_DB,
    K_FACTORS,
    IEC_MOTORS_KW,
    NEMA_MOTORS_HP,
    ASME_FLANGE_CLASSES,
    CONV,
    solveFrictionFactor,
    calcPipeSegment,
    recommendMotor,
    recommendFlangeClass,
    calcSurgeEstimate,
    evaluateSystem
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PetroHydroEngine;
  } else {
    global.PetroHydroEngine = PetroHydroEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
