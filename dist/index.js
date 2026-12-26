#!/usr/bin/env node

// src/index.ts
import readline from "node:readline";

// ../../src/lib/engines/true-solar-time.ts
function pad2(n) {
  return String(n).padStart(2, "0");
}
function dayOfYear(year, month, day) {
  const start = Date.UTC(year, 0, 1);
  const current = Date.UTC(year, month - 1, day);
  return Math.floor((current - start) / 864e5) + 1;
}
function calculateEquationOfTimeMinutes(year, month, day) {
  const n = dayOfYear(year, month, day);
  const bRad = 2 * Math.PI / 365 * (n - 81);
  const eot = 9.87 * Math.sin(2 * bRad) - 7.53 * Math.cos(bRad) - 1.5 * Math.sin(bRad);
  return Math.round(eot * 100) / 100;
}
function calculateTrueSolarTime(input) {
  const apply = input.applyTrueSolarTime ?? true;
  const standardMeridian = input.utcOffsetHours * 15;
  const longitudeOffsetMinutes = Math.round((input.longitude - standardMeridian) * 4 * 100) / 100;
  const equationOfTimeMinutes = calculateEquationOfTimeMinutes(input.year, input.month, input.day);
  const totalOffsetMinutes = apply ? Math.round((longitudeOffsetMinutes + equationOfTimeMinutes) * 100) / 100 : 0;
  const civilMs = Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute, 0);
  const adjustedDate = new Date(civilMs + Math.round(totalOffsetMinutes * 6e4));
  const year = adjustedDate.getUTCFullYear();
  const month = adjustedDate.getUTCMonth() + 1;
  const day = adjustedDate.getUTCDate();
  const hour = adjustedDate.getUTCHours();
  const minute = adjustedDate.getUTCMinutes();
  return {
    civilIso: `${input.year}-${pad2(input.month)}-${pad2(input.day)} ${pad2(input.hour)}:${pad2(input.minute)}`,
    solarIso: `${year}-${pad2(month)}-${pad2(day)} ${pad2(hour)}:${pad2(minute)}`,
    year,
    month,
    day,
    hour,
    minute,
    longitudeOffsetMinutes,
    equationOfTimeMinutes,
    totalOffsetMinutes,
    applied: apply
  };
}

// ../../src/lib/engines/bazi.ts
import { Solar } from "lunar-typescript";
import { getBaziChart } from "shunshi-bazi-core";
var STEM_ELEMENT = {
  \u7532: { element: "wood", polarity: "yang" },
  \u4E59: { element: "wood", polarity: "yin" },
  \u4E19: { element: "fire", polarity: "yang" },
  \u4E01: { element: "fire", polarity: "yin" },
  \u620A: { element: "earth", polarity: "yang" },
  \u5DF1: { element: "earth", polarity: "yin" },
  \u5E9A: { element: "metal", polarity: "yang" },
  \u8F9B: { element: "metal", polarity: "yin" },
  \u58EC: { element: "water", polarity: "yang" },
  \u7678: { element: "water", polarity: "yin" }
};
var BRANCH_ELEMENT = {
  \u5B50: "water",
  \u4E11: "earth",
  \u5BC5: "wood",
  \u536F: "wood",
  \u8FB0: "earth",
  \u5DF3: "fire",
  \u5348: "fire",
  \u672A: "earth",
  \u7533: "metal",
  \u9149: "metal",
  \u620C: "earth",
  \u4EA5: "water"
};
var EL_CYCLE = ["wood", "fire", "earth", "metal", "water"];
function getResourceElement(el) {
  return EL_CYCLE[(EL_CYCLE.indexOf(el) + 4) % 5];
}
function getOutputElement(el) {
  return EL_CYCLE[(EL_CYCLE.indexOf(el) + 1) % 5];
}
function getWealthElement(el) {
  return EL_CYCLE[(EL_CYCLE.indexOf(el) + 2) % 5];
}
function getOfficerElement(el) {
  return EL_CYCLE[(EL_CYCLE.indexOf(el) + 3) % 5];
}
function dedupeStrings(items) {
  if (!items || items.length === 0) return [];
  return Array.from(new Set(items.filter(Boolean)));
}
function parsePct(raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === "string") {
    const n = parseFloat(raw.replace("%", ""));
    if (Number.isFinite(n)) return Math.round(n);
  }
  return null;
}
function buildDeterministicAnalysis(dayEl, pillars, fiveElements) {
  const resourceEl = getResourceElement(dayEl);
  const outputEl = getOutputElement(dayEl);
  const wealthEl = getWealthElement(dayEl);
  const officerEl = getOfficerElement(dayEl);
  const monthZhiEl = pillars[1]?.elementPair[1] ?? "earth";
  const monthSeasonSupport = monthZhiEl === dayEl || monthZhiEl === resourceEl ? "in_season" : monthZhiEl === outputEl ? "neutral" : "out_of_season";
  const baseSupport = (fiveElements[dayEl] ?? 0) + (fiveElements[resourceEl] ?? 0);
  const seasonAdjust = monthSeasonSupport === "in_season" ? 8 : monthSeasonSupport === "out_of_season" ? -6 : 0;
  const supportPct = Math.max(12, Math.min(88, Math.round(baseSupport + seasonAdjust)));
  const strength = supportPct >= 56 ? "strong" : supportPct <= 43 ? "weak" : "balanced";
  const sortedByWeakness = Object.entries(fiveElements).sort(
    (a, b) => a[1] - b[1]
  );
  const lackingElement = sortedByWeakness[0][0];
  let favorableElements;
  let unfavorableElements;
  if (strength === "strong") {
    const drainCandidates = [wealthEl, officerEl, outputEl].sort(
      (a, b) => fiveElements[a] - fiveElements[b]
    );
    favorableElements = drainCandidates.slice(0, 2);
    unfavorableElements = [dayEl, resourceEl];
  } else if (strength === "weak") {
    favorableElements = [resourceEl, dayEl];
    unfavorableElements = [officerEl, wealthEl];
  } else {
    const second = sortedByWeakness[1]?.[0] ?? wealthEl;
    favorableElements = [lackingElement, second];
    const strongest = sortedByWeakness[sortedByWeakness.length - 1][0];
    unfavorableElements = [strongest];
  }
  const monthTenGod = pillars[1]?.tenGod || "";
  const monthMainHiddenTenGod = pillars[1]?.hiddenTenGods[0] || "";
  const rawPatternStar = monthTenGod && monthTenGod !== "\u6BD4\u80A9" && monthTenGod !== "\u52AB\u8D22" ? monthTenGod : monthMainHiddenTenGod && monthMainHiddenTenGod !== "\u6BD4\u80A9" && monthMainHiddenTenGod !== "\u52AB\u8D22" ? monthMainHiddenTenGod : monthMainHiddenTenGod === "\u6BD4\u80A9" ? "\u5EFA\u7984" : monthMainHiddenTenGod === "\u52AB\u8D22" ? "\u6708\u5203" : "\u4E2D\u548C";
  const patternName = `${rawPatternStar}\u683C`;
  const tenGodFreq = /* @__PURE__ */ new Map();
  for (const p of pillars) {
    if (p.tenGod && p.tenGod !== "\u65E5\u4E3B" && p.tenGod !== "\u5143\u7537" && p.tenGod !== "\u5143\u5973") {
      tenGodFreq.set(p.tenGod, (tenGodFreq.get(p.tenGod) ?? 0) + 2);
    }
    for (const htg of p.hiddenTenGods) {
      tenGodFreq.set(htg, (tenGodFreq.get(htg) ?? 0) + 1);
    }
  }
  const dominantTenGod = Array.from(tenGodFreq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || monthTenGod || "\u6BD4\u80A9";
  return {
    supportPct,
    strength,
    patternName,
    favorableElements,
    unfavorableElements,
    monthSeasonSupport,
    dominantTenGod,
    lackingElement
  };
}
function calculateBaZiChart(input) {
  const ziBoundary = input.ziBoundary ?? "23:00";
  const applyTst = input.applyTrueSolarTime ?? true;
  const tst = calculateTrueSolarTime({
    year: input.year,
    month: input.month,
    day: input.day,
    hour: input.hour,
    minute: input.minute,
    longitude: input.longitude,
    utcOffsetHours: input.utcOffsetHours,
    applyTrueSolarTime: applyTst
  });
  const shunshi = getBaziChart({
    year: input.year,
    month: input.month,
    day: input.day,
    hour: input.hour,
    minute: input.minute,
    gender: input.gender === "male" ? 1 : 0,
    longitude: input.longitude,
    latitude: input.latitude,
    standardMeridian: input.utcOffsetHours * 15,
    useTrueSolarTime: applyTst,
    sect: ziBoundary === "23:00" ? 1 : 2
  });
  const solar = Solar.fromYmdHms(tst.year, tst.month, tst.day, tst.hour, tst.minute, 0);
  const lunar = solar.getLunar();
  const b = shunshi.\u516B\u5B57;
  const rawPillars = [
    { label: "year", data: b.\u67F1\u4F4D\u8BE6\u7EC6.\u5E74\u67F1 },
    { label: "month", data: b.\u67F1\u4F4D\u8BE6\u7EC6.\u6708\u67F1 },
    { label: "day", data: b.\u67F1\u4F4D\u8BE6\u7EC6.\u65E5\u67F1 },
    { label: "hour", data: b.\u67F1\u4F4D\u8BE6\u7EC6.\u65F6\u67F1 }
  ];
  const pillars = rawPillars.map(({ label, data }) => ({
    label,
    gan: data.\u5929\u5E72,
    zhi: data.\u5730\u652F,
    ganZhi: data.\u5E72\u652F,
    tenGod: label === "day" ? "\u65E5\u4E3B" : data.\u4E3B\u661F,
    hiddenStems: data.\u85CF\u5E72,
    hiddenTenGods: data.\u526F\u661F,
    naYin: data.\u7EB3\u97F3,
    lifeStage: data.\u661F\u8FD0,
    selfStage: data.\u81EA\u5750,
    voidBranches: data.\u7A7A\u4EA1,
    shenSha: dedupeStrings(data.\u795E\u715E),
    elementPair: [
      STEM_ELEMENT[data.\u5929\u5E72]?.element ?? "earth",
      BRANCH_ELEMENT[data.\u5730\u652F] ?? "earth"
    ]
  }));
  const rawScores = b.\u4E94\u884C\u5206\u503C;
  const getElPct = (cn) => {
    const entry = rawScores?.[cn];
    if (entry && typeof entry === "object") {
      return parsePct(entry.\u5360\u6BD4) ?? 0;
    }
    return 0;
  };
  const fiveElements = {
    wood: getElPct("\u6728"),
    fire: getElPct("\u706B"),
    earth: getElPct("\u571F"),
    metal: getElPct("\u91D1"),
    water: getElPct("\u6C34")
  };
  const sumPct = fiveElements.wood + fiveElements.fire + fiveElements.earth + fiveElements.metal + fiveElements.water;
  if (sumPct !== 100 && sumPct > 0) {
    const largest = Object.entries(fiveElements).sort(
      (a, b2) => b2[1] - a[1]
    )[0][0];
    fiveElements[largest] = Math.max(0, fiveElements[largest] + (100 - sumPct));
  }
  const dayStem = b.\u65E5\u4E3B || pillars[2].gan;
  const dayInfo = STEM_ELEMENT[dayStem] ?? { element: "wood", polarity: "yang" };
  const interactions = {
    stems: dedupeStrings(b.\u5211\u51B2\u5408\u4F1A?.\u5929\u5E72),
    branches: dedupeStrings(b.\u5211\u51B2\u5408\u4F1A?.\u5730\u652F)
  };
  const auxPalaces = {
    mingGong: b.\u547D\u5BAB || "",
    shenGong: b.\u8EAB\u5BAB || "",
    taiYuan: b.\u80CE\u5143 || "",
    taiXi: b.\u80CE\u606F || ""
  };
  const luckPillars = (b.\u5927\u8FD0 || []).slice(0, 9).map((dy, idx) => ({
    index: idx + 1,
    startAge: dy.\u8D77\u59CB\u5E74\u9F84,
    endAge: dy.\u7ED3\u675F\u5E74\u9F84,
    startYear: dy.\u8D77\u59CB\u5E74\u4EFD,
    endYear: dy.\u7ED3\u675F\u5E74\u4EFD,
    ganZhi: dy.\u5E72\u652F,
    tenGod: dy.\u4E3B\u661F,
    hiddenTenGods: dy.\u85CF\u5E72\u5341\u795E || [],
    lifeStage: dy.\u661F\u8FD0,
    voidBranches: dy.\u7A7A\u4EA1,
    relationToDayMaster: dy.\u65E5\u4E3B\u5173\u7CFB || "",
    isCurrent: Boolean(dy.\u5F53\u524D)
  }));
  const analysis = buildDeterministicAnalysis(dayInfo.element, pillars, fiveElements);
  return {
    engineVersion: "solis-bazi-2.0.0 (shunshi-bazi-core + tyme4ts + Meeus TST)",
    zodiac: b.\u751F\u8096 || "",
    luckStartLabel: b.\u8D77\u8FD0 || "",
    luckStartDate: b.\u8D77\u8FD0\u65E5\u671F || "",
    receipt: {
      civilTime: tst.civilIso,
      trueSolarTime: shunshi.\u771F\u592A\u9633\u65F6?.\u771F\u592A\u9633\u65F6 || tst.solarIso,
      totalOffsetMinutes: tst.totalOffsetMinutes,
      longitudeOffsetMinutes: tst.longitudeOffsetMinutes,
      equationOfTimeMinutes: tst.equationOfTimeMinutes,
      ziBoundary,
      timezone: input.timezone,
      cityName: input.cityName,
      lunarDateLabel: `${lunar.getYearInChinese()}\u5E74 ${lunar.getMonthInChinese()}\u6708${lunar.getDayInChinese()}`,
      solarTermBasis: `Previous: ${lunar.getPrevJie().getName()} \xB7 Next: ${lunar.getNextJie().getName()}`
    },
    dayMaster: {
      stem: dayStem,
      element: dayInfo.element,
      polarity: dayInfo.polarity
    },
    pillars,
    fiveElements,
    interactions,
    auxPalaces,
    analysis,
    luckPillars,
    trueSolarDetail: tst
  };
}

// ../../src/lib/engines/ziwei.ts
import { astro } from "iztro";
function mapHourToChineseTimeIndex(hour) {
  if (hour === 23) return 12;
  if (hour === 0) return 0;
  return Math.floor((hour + 1) / 2);
}
function mapLocaleToIztroLang(locale) {
  switch (locale) {
    case "ja":
      return "ja-JP";
    case "ko":
      return "ko-KR";
    case "zh-hant":
      return "zh-TW";
    case "zh-hans":
      return "zh-CN";
    default:
      return "en-US";
  }
}
function calculateZiWeiChart(input, locale = "zh-hant") {
  const tst = calculateTrueSolarTime({
    year: input.year,
    month: input.month,
    day: input.day,
    hour: input.hour,
    minute: input.minute,
    longitude: input.longitude,
    utcOffsetHours: input.utcOffsetHours,
    applyTrueSolarTime: input.applyTrueSolarTime ?? true
  });
  const solarStr = `${tst.year}-${tst.month}-${tst.day}`;
  const timeIndex = mapHourToChineseTimeIndex(tst.hour);
  const iztroLang = mapLocaleToIztroLang(locale);
  const astrolabe = astro.bySolar(solarStr, timeIndex, input.gender, true, iztroLang);
  const mutagenMap = [];
  const palaces = astrolabe.palaces.map((p) => {
    const majorStars = p.majorStars.map((s) => {
      const mutagen = s.mutagen || "";
      if (mutagen) {
        mutagenMap.push({ mutagen, star: s.name, palaceName: p.name });
      }
      return {
        name: s.name,
        brightness: s.brightness || "",
        mutagen
      };
    });
    const minorStars = p.minorStars.map((s) => {
      if (s.mutagen) {
        mutagenMap.push({ mutagen: s.mutagen, star: s.name, palaceName: p.name });
      }
      return s.mutagen ? `${s.name}(${s.mutagen})` : s.name;
    });
    const adjectiveStars = (p.adjectiveStars || []).slice(0, 4).map((s) => s.name);
    return {
      index: p.index,
      name: p.name,
      heavenlyStem: p.heavenlyStem,
      earthlyBranch: p.earthlyBranch,
      isBodyPalace: p.isBodyPalace,
      majorStars,
      minorStars,
      adjectiveStars,
      decadalRange: p.decadal.range
    };
  });
  return {
    engineVersion: "solis-ziwei-2.0.0 (iztro + Meeus TST)",
    solarDate: astrolabe.solarDate,
    lunarDate: astrolabe.lunarDate,
    chineseDate: astrolabe.chineseDate,
    fiveElementsClass: astrolabe.fiveElementsClass,
    soulStar: astrolabe.soul,
    bodyStar: astrolabe.body,
    zodiac: astrolabe.zodiac,
    mutagenMap,
    palaces
  };
}

// ../../src/lib/engines/astrology.ts
import * as Astronomy from "astronomy-engine";
var ZODIAC_SIGNS = [
  "Aries",
  "Taurus",
  "Gemini",
  "Cancer",
  "Leo",
  "Virgo",
  "Libra",
  "Scorpio",
  "Sagittarius",
  "Capricorn",
  "Aquarius",
  "Pisces"
];
var SIGN_ELEMENT = {
  Aries: "fire",
  Leo: "fire",
  Sagittarius: "fire",
  Taurus: "earth",
  Virgo: "earth",
  Capricorn: "earth",
  Gemini: "air",
  Libra: "air",
  Aquarius: "air",
  Cancer: "water",
  Scorpio: "water",
  Pisces: "water"
};
var SIGN_MODALITY = {
  Aries: "cardinal",
  Cancer: "cardinal",
  Libra: "cardinal",
  Capricorn: "cardinal",
  Taurus: "fixed",
  Leo: "fixed",
  Scorpio: "fixed",
  Aquarius: "fixed",
  Gemini: "mutable",
  Virgo: "mutable",
  Sagittarius: "mutable",
  Pisces: "mutable"
};
function normalizeDeg(deg) {
  return (deg % 360 + 360) % 360;
}
function longitudeToSign(lon) {
  const norm = normalizeDeg(lon);
  const signIndex = Math.floor(norm / 30);
  const degreeInSign = Math.round((norm - signIndex * 30) * 100) / 100;
  return { sign: ZODIAC_SIGNS[signIndex], degreeInSign, signIndex };
}
function calculateAscAndMc(dateUtc, latitude, longitude) {
  const gmstHours = Astronomy.SiderealTime(dateUtc);
  const lstDeg = normalizeDeg(gmstHours * 15 + longitude);
  const ramc = lstDeg * Math.PI / 180;
  const latRad = latitude * Math.PI / 180;
  const epsRad = 23.4392911 * Math.PI / 180;
  const y = -Math.cos(ramc);
  const x = Math.sin(ramc) * Math.cos(epsRad) + Math.tan(latRad) * Math.sin(epsRad);
  const ascRad = Math.atan2(y, x);
  const ascLon = normalizeDeg(ascRad * 180 / Math.PI + 180);
  const mcRad = Math.atan2(Math.sin(ramc), Math.cos(ramc) * Math.cos(epsRad));
  const mcLon = normalizeDeg(mcRad * 180 / Math.PI);
  const icLon = normalizeDeg(mcLon + 180);
  const dscLon = normalizeDeg(ascLon + 180);
  const arcSpan = (from, to) => normalizeDeg(to - from);
  const q1 = arcSpan(ascLon, icLon);
  const q4 = arcSpan(mcLon, ascLon);
  const placidusCusps = [
    ascLon,
    normalizeDeg(ascLon + q1 / 3),
    normalizeDeg(ascLon + 2 * q1 / 3),
    icLon,
    normalizeDeg(icLon + q4 / 3),
    normalizeDeg(icLon + 2 * q4 / 3),
    dscLon,
    normalizeDeg(dscLon + q1 / 3),
    normalizeDeg(dscLon + 2 * q1 / 3),
    mcLon,
    normalizeDeg(mcLon + q4 / 3),
    normalizeDeg(mcLon + 2 * q4 / 3)
  ].map((c) => Math.round(c * 100) / 100);
  return { ascLon, mcLon, placidusCusps };
}
function houseFromCusps(lon, cusps) {
  const norm = normalizeDeg(lon);
  for (let i = 0; i < 12; i++) {
    const start = cusps[i];
    const end = cusps[(i + 1) % 12];
    const span = normalizeDeg(end - start);
    const offset = normalizeDeg(norm - start);
    if (offset < span) return i + 1;
  }
  return 1;
}
function calculateNorthNodeLon(dateUtc) {
  const jd = dateUtc.getTime() / 864e5 + 24405875e-1;
  const T = (jd - 2451545) / 36525;
  return normalizeDeg(125.04452 - 1934.136261 * T + 20708e-7 * T * T);
}
function calculateChironLon(dateUtc) {
  const jd = dateUtc.getTime() / 864e5 + 24405875e-1;
  const yearsFromPeri = (jd - 24501275e-1) / 365.25;
  const meanAnomaly = yearsFromPeri / 50.76 * 2 * Math.PI % (2 * Math.PI);
  const e = 0.3786;
  let E = meanAnomaly;
  for (let k = 0; k < 5; k++) {
    E = meanAnomaly + e * Math.sin(E);
  }
  const trueAnomaly = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  const lon = trueAnomaly * 180 / Math.PI + 190.4;
  return normalizeDeg(lon);
}
var PLANET_LIST = [
  { name: "Sun", body: Astronomy.Body.Sun },
  { name: "Moon", body: Astronomy.Body.Moon },
  { name: "Mercury", body: Astronomy.Body.Mercury },
  { name: "Venus", body: Astronomy.Body.Venus },
  { name: "Mars", body: Astronomy.Body.Mars },
  { name: "Jupiter", body: Astronomy.Body.Jupiter },
  { name: "Saturn", body: Astronomy.Body.Saturn },
  { name: "Uranus", body: Astronomy.Body.Uranus },
  { name: "Neptune", body: Astronomy.Body.Neptune },
  { name: "Pluto", body: Astronomy.Body.Pluto }
];
var ASPECT_RULES = [
  { name: "Conjunction", angle: 0, orb: 7 },
  { name: "Sextile", angle: 60, orb: 5 },
  { name: "Square", angle: 90, orb: 6 },
  { name: "Trine", angle: 120, orb: 6 },
  { name: "Opposition", angle: 180, orb: 7 }
];
function calculateWesternChart(input) {
  const localAsUtcMs = Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute, 0);
  const utcDate = new Date(localAsUtcMs - Math.round(input.utcOffsetHours * 36e5));
  const { ascLon, mcLon, placidusCusps } = calculateAscAndMc(utcDate, input.latitude, input.longitude);
  const ascInfo = longitudeToSign(ascLon);
  const mcInfo = longitudeToSign(mcLon);
  const elements = { fire: 0, earth: 0, air: 0, water: 0 };
  const modalities = { cardinal: 0, fixed: 0, mutable: 0 };
  const planets = PLANET_LIST.map(({ name, body }) => {
    let eclipticLon;
    if (body === Astronomy.Body.Sun) {
      eclipticLon = Astronomy.SunPosition(utcDate).elon;
    } else if (body === Astronomy.Body.Moon) {
      eclipticLon = Astronomy.EclipticGeoMoon(utcDate).lon;
    } else {
      const geoVec = Astronomy.GeoVector(body, utcDate, true);
      eclipticLon = Astronomy.Ecliptic(geoVec).elon;
    }
    const normLon = normalizeDeg(eclipticLon);
    const { sign, degreeInSign, signIndex } = longitudeToSign(normLon);
    const house = (signIndex - ascInfo.signIndex + 12) % 12 + 1;
    const housePlacidus = houseFromCusps(normLon, placidusCusps);
    elements[SIGN_ELEMENT[sign]] += 1;
    modalities[SIGN_MODALITY[sign]] += 1;
    return {
      body: name,
      longitude: Math.round(normLon * 100) / 100,
      sign,
      degreeInSign,
      house,
      housePlacidus
    };
  });
  const northNodeLon = calculateNorthNodeLon(utcDate);
  const southNodeLon = normalizeDeg(northNodeLon + 180);
  const chironLon = calculateChironLon(utcDate);
  const makeSpecialPoint = (key, labelEn, labelZh, symbol, lon) => {
    const info = longitudeToSign(lon);
    return {
      key,
      labelEn,
      labelZh,
      symbol,
      longitude: Math.round(lon * 100) / 100,
      sign: info.sign,
      degreeInSign: info.degreeInSign,
      house: (info.signIndex - ascInfo.signIndex + 12) % 12 + 1,
      housePlacidus: houseFromCusps(lon, placidusCusps)
    };
  };
  const specialPoints = [
    makeSpecialPoint("MC", "Midheaven (MC)", "\u5929\u9876 MC", "MC", mcLon),
    makeSpecialPoint("NorthNode", "North Node", "\u5317\u4EA4\u70B9", "\u260A", northNodeLon),
    makeSpecialPoint("SouthNode", "South Node", "\u5357\u4EA4\u70B9", "\u260B", southNodeLon),
    makeSpecialPoint("Chiron", "Chiron", "\u51EF\u9F99\u661F", "\u26B7", chironLon)
  ];
  const aspects = [];
  for (let i = 0; i < planets.length; i++) {
    for (let j = i + 1; j < planets.length; j++) {
      const diffRaw = Math.abs(planets[i].longitude - planets[j].longitude);
      const sep = diffRaw > 180 ? 360 - diffRaw : diffRaw;
      for (const rule of ASPECT_RULES) {
        const orb = Math.round(Math.abs(sep - rule.angle) * 100) / 100;
        if (orb <= rule.orb) {
          aspects.push({
            bodyA: planets[i].body,
            bodyB: planets[j].body,
            aspect: rule.name,
            orb
          });
          break;
        }
      }
    }
  }
  aspects.sort((a, b) => a.orb - b.orb);
  return {
    engineVersion: "solis-astro-2.1.0 (astronomy-engine \xB7 Tropical \xB7 Whole-Sign & Placidus + MC/Nodes/Chiron)",
    utcIso: utcDate.toISOString(),
    ascendantLongitude: Math.round(ascLon * 100) / 100,
    ascendantSign: ascInfo.sign,
    ascendantDegree: ascInfo.degreeInSign,
    mcLongitude: Math.round(mcLon * 100) / 100,
    mcSign: mcInfo.sign,
    mcDegree: mcInfo.degreeInSign,
    placidusCusps,
    specialPoints,
    sunSign: planets[0].sign,
    moonSign: planets[1].sign,
    elements,
    modalities,
    planets,
    aspects: aspects.slice(0, 18)
  };
}

// ../../src/lib/engines/human-design.ts
import * as Astronomy2 from "astronomy-engine";

// ../../src/lib/i18n/locale-helper.ts
function pickL(locale, copy) {
  switch (locale) {
    case "en":
      return copy.en;
    case "ja":
      return copy.ja;
    case "ko":
      return copy.ko;
    case "zh-hans":
      return copy.zhHans ?? copy.zh;
    default:
      return copy.zh;
  }
}
function localizeFiveElement(locale, el) {
  const table = {
    wood: { en: "Wood", ja: "\u6728", ko: "\uBAA9(\u6728)", zh: "\u6728" },
    fire: { en: "Fire", ja: "\u706B", ko: "\uD654(\u706B)", zh: "\u706B" },
    earth: { en: "Earth", ja: "\u571F", ko: "\uD1A0(\u571F)", zh: "\u571F" },
    metal: { en: "Metal", ja: "\u91D1", ko: "\uAE08(\u91D1)", zh: "\u91D1" },
    water: { en: "Water", ja: "\u6C34", ko: "\uC218(\u6C34)", zh: "\u6C34" }
  };
  return table[el] ? pickL(locale, table[el]) : el;
}

// ../../src/lib/engines/human-design.ts
var RAVE_GATES_ORDER = [
  41,
  19,
  13,
  49,
  30,
  55,
  37,
  63,
  22,
  36,
  25,
  17,
  21,
  51,
  42,
  3,
  27,
  24,
  2,
  23,
  8,
  20,
  16,
  35,
  45,
  12,
  15,
  52,
  39,
  53,
  62,
  56,
  31,
  33,
  7,
  4,
  29,
  59,
  40,
  64,
  47,
  6,
  46,
  18,
  48,
  57,
  32,
  50,
  28,
  44,
  1,
  43,
  14,
  34,
  9,
  5,
  26,
  11,
  10,
  58,
  38,
  54,
  61,
  60
];
var CHANNELS = [
  {
    a: 64,
    b: 47,
    centers: ["head", "ajna"],
    name: { en: "Abstraction (64-47)", ja: "\u62BD\u8C61\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (64\u201347)", ko: "\uCD94\uC0C1\uD654 \uCC44\uB110 (64\u201347)", zh: "\u62BD\u8C61\u601D\u8003\u901A\u9053 (64\u201347)" },
    desc: { en: "Turns past lived experiences into piercing narrative insights.", ja: "\u904E\u53BB\u306E\u7D4C\u9A13\u3092\u6DF1\u3044\u6D1E\u5BDF\u3068\u8AAC\u5F97\u529B\u3042\u308B\u7269\u8A9E\u3078\u6607\u83EF\u3059\u308B\u601D\u8003\u529B\u3067\u3059\u3002", ko: "\uC9C0\uB09C \uACBD\uD5D8\uC744 \uB0A0\uCE74\uB85C\uC6B4 \uD1B5\uCC30\uACFC \uC124\uB4DD\uB825 \uC788\uB294 \uC774\uC57C\uAE30\uB85C \uC5EE\uC5B4\uB0B4\uB294 \uD798\uC774\uC5D0\uC694.", zh: "\u628A\u904E\u5F80\u6DF7\u4E82\u7D93\u6B77\u6C89\u6FB1\u6210\u6DF1\u523B\u6D1E\u5BDF\u8207\u597D\u6545\u4E8B\u7684\u7B56\u5283\u8166\u3002" }
  },
  {
    a: 61,
    b: 24,
    centers: ["head", "ajna"],
    name: { en: "Awareness (61-24)", ja: "\u6C17\u3065\u304D\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (61\u201324)", ko: "\uC790\uAC01 \uCC44\uB110 (61\u201324)", zh: "\u89BA\u5BDF\u901A\u9053 (61\u201324)" },
    desc: { en: "Original thinker driven to decode life's deepest mysteries.", ja: "\u672C\u8CEA\u3092\u7E70\u308A\u8FD4\u3057\u719F\u8003\u3057\u3001\u72EC\u81EA\u306E\u3072\u3089\u3081\u304D\u3078\u5230\u9054\u3059\u308B\u601D\u60F3\u5BB6\u30BF\u30A4\u30D7\u3067\u3059\u3002", ko: "\uBCF8\uC9C8\uC744 \uC9D1\uC694\uD558\uAC8C \uC0AC\uC720\uD574 \uB3C5\uCC3D\uC801\uC778 \uAE68\uB2EC\uC74C\uC5D0 \uB2FF\uB294 \uC0AC\uC0C1\uAC00 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u5929\u751F\u601D\u60F3\u5BB6\uFF0C\u6703\u53CD\u8986\u5480\u56BC\u672C\u8CEA\u76F4\u5230\u7A81\u7136\u9813\u609F\u7B54\u6848\u3002" }
  },
  {
    a: 63,
    b: 4,
    centers: ["head", "ajna"],
    name: { en: "Logic (63-4)", ja: "\u8AD6\u7406\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (63\u20134)", ko: "\uB17C\uB9AC \uCC44\uB110 (63\u20134)", zh: "\u908F\u8F2F\u63A8\u6F14\u901A\u9053 (63\u20134)" },
    desc: { en: "Questions weak assumptions to construct bulletproof systems.", ja: "\u524D\u63D0\u306E\u7A74\u3092\u898B\u629C\u304D\u3001\u691C\u8A3C\u53EF\u80FD\u306A\u4ED5\u7D44\u307F\u3067\u5C06\u6765\u30EA\u30B9\u30AF\u3092\u6E1B\u3089\u3059\u529B\u3067\u3059\u3002", ko: "\uD5C8\uC220\uD55C \uC804\uC81C\uB97C \uC9DA\uC5B4\uB0B4\uACE0 \uD0C4\uD0C4\uD55C \uB17C\uB9AC \uAD6C\uC870\uB85C \uBBF8\uB798 \uB9AC\uC2A4\uD06C\uB97C \uC904\uC5EC\uC694.", zh: "\u64C5\u9577\u627E\u6F0F\u6D1E\u3001\u5EFA\u6A21\u578B\uFF0C\u7528\u56B4\u5BC6\u908F\u8F2F\u964D\u4F4E\u672A\u4F86\u98A8\u96AA\u3002" }
  },
  {
    a: 17,
    b: 62,
    centers: ["ajna", "throat"],
    name: { en: "Acceptance (17-62)", ja: "\u53D7\u5BB9\u30FB\u69CB\u6210\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (17\u201362)", ko: "\uC218\uC6A9 \xB7 \uC870\uC9C1\uD654 \uCC44\uB110 (17\u201362)", zh: "\u7D44\u7E54\u8868\u9054\u901A\u9053 (17\u201362)" },
    desc: { en: "Translates complex strategy into crisp, persuasive plans.", ja: "\u8907\u96D1\u306A\u69CB\u60F3\u3092\u5177\u4F53\u7684\u306A\u30C7\u30FC\u30BF\u3068\u624B\u9806\u3078\u6574\u7406\u3057\u3066\u4F1D\u3048\u308B\u4F01\u753B\u529B\u3067\u3059\u3002", ko: "\uBCF5\uC7A1\uD55C \uC804\uB7B5\uC744 \uBA85\uD655\uD55C \uADFC\uAC70\uC640 \uC2E4\uD589 \uACC4\uD68D\uC73C\uB85C \uBC88\uC5ED\uD574 \uB0B4\uB294 \uD45C\uD604\uB825\uC774\uC5D0\uC694.", zh: "\u628A\u62BD\u8C61\u67B6\u69CB\u62C6\u6210\u5177\u9AD4\u6578\u64DA\u8207\u6B65\u9A5F\u7684\u9802\u7D1A\u8868\u9054\u529B\u3002" }
  },
  {
    a: 43,
    b: 23,
    centers: ["ajna", "throat"],
    name: { en: "Structuring (43-23)", ja: "\u69CB\u9020\u5316\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (43\u201323)", ko: "\uAD6C\uC870\uD654 \uD1B5\uCC30 \uCC44\uB110 (43\u201323)", zh: "\u67B6\u69CB\u6D1E\u898B\u901A\u9053 (43\u201323)" },
    desc: { en: "Delivers breakthrough ideas that sound ahead of their time.", ja: "\u6642\u4EE3\u3092\u4E00\u6B69\u5148\u3093\u3058\u308B\u72EC\u5275\u7684\u306A\u8996\u70B9\u3092\u3001\u7684\u78BA\u306A\u30BF\u30A4\u30DF\u30F3\u30B0\u3067\u8A00\u8449\u306B\u3067\u304D\u307E\u3059\u3002", ko: "\uC2DC\uB300\uB97C \uC55E\uC120 \uB3C5\uCC3D\uC801\uC778 \uD1B5\uCC30\uC744 \uC815\uD655\uD55C \uD0C0\uC774\uBC0D\uC5D0 \uD55C\uB9C8\uB514\uB85C \uC815\uB9AC\uD574\uC694.", zh: "\u81EA\u5E36\u53CD\u5E38\u8B58\u5929\u624D\u9748\u611F\uFF0C\u770B\u6E96\u6642\u6A5F\u958B\u53E3\u4E00\u91DD\u898B\u8840\u3002" }
  },
  {
    a: 11,
    b: 56,
    centers: ["ajna", "throat"],
    name: { en: "Curiosity (11-56)", ja: "\u597D\u5947\u5FC3\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (11\u201356)", ko: "\uD638\uAE30\uC2EC \xB7 \uC11C\uC0AC \uCC44\uB110 (11\u201356)", zh: "\u597D\u5947\u6558\u4E8B\u901A\u9053 (11\u201356)" },
    desc: { en: "Magnetic storyteller who sparks vision in audiences.", ja: "\u8C4A\u304B\u306A\u7269\u8A9E\u3067\u4EBA\u306E\u5FC3\u3092\u52D5\u304B\u3057\u3001\u65B0\u3057\u3044\u8996\u754C\u3092\u5E83\u3052\u308B\u8A9E\u308A\u624B\u3067\u3059\u3002", ko: "\uC0DD\uC0DD\uD55C \uC774\uC57C\uAE30\uB85C \uC0AC\uB78C\uB4E4\uC758 \uC2DC\uC120\uC744 \uB04C\uACE0 \uC0C8\uB85C\uC6B4 \uBE44\uC804\uC744 \uC5F4\uC5B4\uC8FC\uB294 \uC7AC\uB2A5\uC774\uC5D0\uC694.", zh: "\u5929\u751F\u8AAA\u66F8\u4EBA\u8207\u5167\u5BB9\u78C1\u9435\uFF0C\u64C5\u9577\u7528\u6545\u4E8B\u6253\u52D5\u4EBA\u5FC3\u3002" }
  },
  {
    a: 16,
    b: 48,
    centers: ["throat", "spleen"],
    name: { en: "Wavelength (16-48)", ja: "\u624D\u80FD\u30FB\u6CE2\u9577\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (16\u201348)", ko: "\uC7AC\uB2A5 \xB7 \uD30C\uC7A5 \uCC44\uB110 (16\u201348)", zh: "\u624D\u83EF\u5C08\u7CBE\u901A\u9053 (16\u201348)" },
    desc: { en: "Compounds deep mastery through deliberate craft repetition.", ja: "\u53CD\u5FA9\u3068\u719F\u7DF4\u306B\u3088\u3063\u3066\u5C02\u9580\u6280\u8853\u3092\u63FA\u308B\u304C\u306A\u3044\u5F37\u307F\u3078\u3068\u78E8\u304D\u4E0A\u3052\u307E\u3059\u3002", ko: "\uBC18\uBCF5 \uC218\uB828\uC73C\uB85C \uC804\uBB38\uC131\uC744 \uB3C5\uBCF4\uC801\uC778 \uAE4A\uC774\uAE4C\uC9C0 \uB04C\uC5B4\uC62C\uB9AC\uB294 \uC7A5\uC778 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u9760\u53CD\u8986\u7CBE\u9032\u628A\u5C08\u696D\u7149\u6210\u5927\u5E2B\u7D1A\u6DF1\u5EA6\u8207\u9AD8\u5BA2\u55AE\u58C1\u58D8\u3002" }
  },
  {
    a: 20,
    b: 57,
    centers: ["throat", "spleen"],
    name: { en: "Brainwave (20-57)", ja: "\u76F4\u89B3\u30FB\u30D6\u30EC\u30A4\u30F3\u30A6\u30A7\u30FC\u30D6 (20\u201357)", ko: "\uC9C1\uAD00 \xB7 \uBE0C\uB808\uC778\uC6E8\uC774\uBE0C \uCC44\uB110 (20\u201357)", zh: "\u76F4\u89BA\u7576\u4E0B\u901A\u9053 (20\u201357)" },
    desc: { en: "Razor-sharp split-second intuition spoken directly into action.", ja: "\u305D\u306E\u77AC\u9593\u306B\u8D70\u308B\u92ED\u3044\u76F4\u611F\u304C\u3001\u9577\u3044\u719F\u8003\u3088\u308A\u3082\u7684\u78BA\u306A\u7B54\u3048\u3092\u793A\u3057\u307E\u3059\u3002", ko: "\uCC30\uB098\uC758 \uC9C1\uAD00\uC774 \uAE34 \uBD84\uC11D\uBCF4\uB2E4 \uD6E8\uC52C \uC815\uD655\uD558\uAC8C \uD575\uC2EC\uC744 \uC9DA\uC5B4\uB0B4\uB294 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u6975\u901F\u7576\u4E0B\u76F4\u89BA\uFF0C\u7B2C\u4E00\u79D2\u7684\u8EAB\u9AD4\u8B66\u89BA\u5F80\u5F80\u6BD4\u9577\u7BC7\u5206\u6790\u6E96\u3002" }
  },
  {
    a: 20,
    b: 34,
    centers: ["throat", "sacral"],
    name: { en: "Charisma (20-34)", ja: "\u30AB\u30EA\u30B9\u30DE\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (20\u201334)", ko: "\uCE74\uB9AC\uC2A4\uB9C8 \uC2E4\uD589 \uCC44\uB110 (20\u201334)", zh: "\u9B45\u529B\u57F7\u884C\u901A\u9053 (20\u201334)" },
    desc: { en: "Pure Manifesting Generator powerhouse\u2014turns busy passion into visible output.", ja: "\u60C5\u71B1\u3092\u6CE8\u3052\u308B\u5BFE\u8C61\u306B\u51FA\u4F1A\u3046\u3068\u5727\u5012\u7684\u306A\u884C\u52D5\u529B\u3067\u5F62\u306B\u3059\u308B\u63A8\u9032\u529B\u3067\u3059\u3002", ko: "\uAC00\uC2B4 \uB6F0\uB294 \uC77C\uC5D0 \uBAB0\uC785\uD558\uBA74 \uB208\uBD80\uC2E0 \uC18D\uB3C4\uB85C \uACB0\uACFC\uBB3C\uC744 \uB9CC\uB4E4\uC5B4 \uB0B4\uB294 \uC5D4\uC9C4\uC774\uC5D0\uC694.", zh: "\u7D93\u5178\u986F\u793A\u751F\u7522\u8005\u8D85\u5F37\u52D5\u80FD\u901A\u9053\uFF0C\u71B1\u611B\u7684\u4E8B\u4E00\u6295\u5165\u5C31\u505C\u4E0D\u4E0B\u4F86\u3002" }
  },
  {
    a: 20,
    b: 10,
    centers: ["throat", "g"],
    name: { en: "Awakening (20-10)", ja: "\u76EE\u899A\u3081\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (20\u201310)", ko: "\uAC01\uC131 \xB7 \uBCF8\uC5F0 \uCC44\uB110 (20\u201310)", zh: "\u89BA\u9192\u672C\u6211\u901A\u9053 (20\u201310)" },
    desc: { en: "Leads simply by refusing to fake who they are.", ja: "\u81EA\u5206\u3089\u3057\u3055\u306B\u8AA0\u5B9F\u3067\u3042\u308B\u307B\u3069\u3001\u81EA\u7136\u3068\u5468\u56F2\u306E\u4FE1\u983C\u3068\u5171\u611F\u3092\u96C6\u3081\u307E\u3059\u3002", ko: "\uC2A4\uC2A4\uB85C\uC5D0\uAC8C \uC194\uC9C1\uD558\uAC8C \uC0B4\uC218\uB85D \uC790\uC5F0\uC2A4\uB7FD\uAC8C \uC2E0\uB8B0\uC640 \uC601\uD5A5\uB825\uC774 \uB530\uB77C\uC624\uB294 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u8D8A\u5FE0\u65BC\u81EA\u6211\u672C\u8272\uFF0C\u8D8A\u80FD\u81EA\u7136\u5438\u5F15\u8FFD\u96A8\u8005\u8207\u9AD8\u4FE1\u4EFB\u5408\u4F5C\u3002" }
  },
  {
    a: 31,
    b: 7,
    centers: ["throat", "g"],
    name: { en: "The Alpha (31-7)", ja: "\u30A2\u30EB\u30D5\u30A1\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (31\u20137)", ko: "\uC54C\uD30C \uB9AC\uB354\uC2ED \uCC44\uB110 (31\u20137)", zh: "\u9818\u8896\u898F\u5283\u901A\u9053 (31\u20137)" },
    desc: { en: "Democratic leader invited to chart future direction.", ja: "\u5468\u56F2\u306E\u4FE1\u983C\u3092\u53D7\u3051\u3066\u63A8\u6319\u3055\u308C\u3001\u672A\u6765\u306E\u65B9\u5411\u6027\u3092\u63CF\u304F\u30EA\u30FC\u30C0\u30FC\u8CC7\u8CEA\u3067\u3059\u3002", ko: "\uC8FC\uBCC0\uC758 \uCD94\uB300\uB97C \uBC1B\uC544 \uD300\uC758 \uBBF8\uB798 \uBC29\uD5A5\uC744 \uC124\uACC4\uD558\uB294 \uC804\uB7B5\uC801 \uB9AC\uB354 \uAE30\uC9C8\uC774\uC5D0\uC694.", zh: "\u5929\u751F\u88AB\u63A8\u8209\u7684\u7B56\u7565\u9818\u8896\uFF0C\u64C5\u9577\u66FF\u5718\u968A\u6307\u51FA\u672A\u4F86\u65B9\u5411\u3002" }
  },
  {
    a: 8,
    b: 1,
    centers: ["throat", "g"],
    name: { en: "Inspiration (8-1)", ja: "\u30A4\u30F3\u30B9\u30D4\u30EC\u30FC\u30B7\u30E7\u30F3\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (8\u20131)", ko: "\uC601\uAC10 \xB7 \uCC3D\uC870 \uCC44\uB110 (8\u20131)", zh: "\u5275\u610F\u699C\u6A23\u901A\u9053 (8\u20131)" },
    desc: { en: "Original personal brand that empowers others by standing out.", ja: "\u72EC\u81EA\u306E\u7F8E\u610F\u8B58\u3068\u8868\u73FE\u306B\u3088\u3063\u3066\u5468\u56F2\u306B\u523A\u6FC0\u3092\u4E0E\u3048\u308B\u30AF\u30EA\u30A8\u30A4\u30C6\u30A3\u30D6\u8EF8\u3067\u3059\u3002", ko: "\uACE0\uC720\uD55C \uBBF8\uAC10\uACFC \uC624\uB9AC\uC9C0\uB110\uB9AC\uD2F0\uB85C \uC790\uC5F0\uC2A4\uB7FD\uAC8C \uD2B8\uB80C\uB4DC\uB97C \uC774\uB044\uB294 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u9760\u7368\u7279\u5BE9\u7F8E\u8207\u539F\u5275\u4F5C\u54C1\u5E36\u52D5\u98A8\u6F6E\u7684\u5275\u610F\u699C\u6A23\u901A\u9053\u3002" }
  },
  {
    a: 33,
    b: 13,
    centers: ["throat", "g"],
    name: { en: "The Prodigal (33-13)", ja: "\u8A3C\u4EBA\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (33\u201313)", ko: "\uACBD\uCCAD \xB7 \uC99D\uC778 \uCC44\uB110 (33\u201313)", zh: "\u50BE\u807D\u898B\u8B49\u901A\u9053 (33\u201313)" },
    desc: { en: "People confess secrets to you\u2014gifted advisor and historian.", ja: "\u4EBA\u304C\u81EA\u7136\u3068\u672C\u97F3\u3092\u6253\u3061\u660E\u3051\u308B\u805E\u304D\u624B\u3067\u3042\u308A\u3001\u7D4C\u9A13\u3092\u77E5\u6075\u3078\u9084\u5143\u3067\u304D\u307E\u3059\u3002", ko: "\uC0AC\uB78C\uB4E4\uC774 \uC790\uC5F0\uC2A4\uB7FD\uAC8C \uC18D\uB9C8\uC74C\uC744 \uD138\uC5B4\uB193\uB294 \uB6F0\uC5B4\uB09C \uACBD\uCCAD\uAC00\uC774\uC790 \uC870\uC5B8\uC790\uC608\uC694.", zh: "\u5225\u4EBA\u7E3D\u5FCD\u4E0D\u4F4F\u5411\u4F60\u5410\u9732\u771F\u5FC3\u8A71\uFF0C\u5929\u751F\u5177\u5099\u9AD8\u7AEF\u9867\u554F\u8207\u5FA9\u76E4\u529B\u3002" }
  },
  {
    a: 45,
    b: 21,
    centers: ["throat", "heart"],
    name: { en: "Money Line (45-21)", ja: "\u30DE\u30CD\u30FC\u30E9\u30A4\u30F3 (45\u201321)", ko: "\uBA38\uB2C8 \uB77C\uC778 \xB7 \uC8FC\uB3C4 \uCC44\uB110 (45\u201321)", zh: "\u91D1\u9322\u638C\u63A7\u901A\u9053 (45\u201321)" },
    desc: { en: "Direct motor-to-throat wealth & executive autonomy channel.", ja: "\u88C1\u91CF\u3068\u4E88\u7B97\u3092\u81EA\u3089\u63E1\u308B\u3053\u3068\u3067\u6700\u5927\u306E\u6210\u679C\u3092\u751F\u3080\u7D4C\u55B6\u30FB\u8CC7\u7523\u7BA1\u7406\u8EF8\u3067\u3059\u3002", ko: "\uC2A4\uC2A4\uB85C \uACB0\uC815\uAD8C\uACFC \uC608\uC0B0\uC744 \uC950\uACE0 \uC8FC\uB3C4\uD560 \uB54C \uC7AC\uBB3C\uC6B4\uC774 \uADF9\uB300\uD654\uB418\uB294 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u7D93\u5178\u8CA1\u5BCC\u4E3B\u5C0E\u901A\u9053\uFF1A\u6700\u9069\u5408\u81EA\u5DF1\u7576\u8001\u95C6\u3001\u63E1\u9810\u7B97\u8207\u638C\u63E1\u5B9A\u50F9\u6B0A\u3002" }
  },
  {
    a: 12,
    b: 22,
    centers: ["throat", "solar_plexus"],
    name: { en: "Openness (12-22)", ja: "\u958B\u653E\u6027\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (12\u201322)", ko: "\uAC1C\uBC29\uC131 \xB7 \uB9E4\uB825 \uCC44\uB110 (12\u201322)", zh: "\u958B\u653E\u9B45\u529B\u901A\u9053 (12\u201322)" },
    desc: { en: "Emotionally magnetic voice that moves rooms when in the right mood.", ja: "\u5FC3\u304C\u4E57\u3063\u305F\u77AC\u9593\u306E\u8A00\u8449\u3068\u4F47\u307E\u3044\u304C\u3001\u5834\u306E\u7A7A\u6C17\u3092\u4E00\u5909\u3055\u305B\u308B\u9B45\u529B\u3092\u6301\u3061\u307E\u3059\u3002", ko: "\uAC10\uC815\uC774 \uBB34\uB974\uC775\uC5C8\uC744 \uB54C \uAC74\uB124\uB294 \uD55C\uB9C8\uB514\uAC00 \uBD84\uC704\uAE30\uB97C \uB2E8\uBC88\uC5D0 \uC0AC\uB85C\uC7A1\uB294 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u6975\u5177\u60C5\u7DD2\u611F\u67D3\u529B\u7684\u9B45\u529B\u901A\u9053\uFF0C\u72C0\u614B\u5C0D\u4E86\u8AAA\u4E00\u53E5\u8A71\u5C31\u80FD\u6539\u5BEB\u5C40\u9762\u3002" }
  },
  {
    a: 35,
    b: 36,
    centers: ["throat", "solar_plexus"],
    name: { en: "Transitoriness (35-36)", ja: "\u7121\u5E38\u30FB\u4F53\u9A13\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (35\u201336)", ko: "\uCCB4\uD5D8 \xB7 \uBCC0\uD654 \uCC44\uB110 (35\u201336)", zh: "\u7121\u5E38\u6B77\u7DF4\u901A\u9053 (35\u201336)" },
    desc: { en: "Lives for bold new experiences and transforms crises into wisdom.", ja: "\u591A\u5F69\u306A\u5B9F\u4F53\u9A13\u3068\u30D4\u30F3\u30C1\u306E\u7A81\u7834\u3092\u901A\u3058\u3066\u3001\u63FA\u308B\u304C\u306A\u3044\u77E5\u6075\u3092\u7BC9\u304D\u307E\u3059\u3002", ko: "\uD48D\uBD80\uD55C \uD604\uC7A5 \uACBD\uD5D8\uACFC \uC704\uAE30 \uB3CC\uD30C\uB97C \uD1B5\uD574 \uB2E8\uB2E8\uD55C \uB0B4\uACF5\uC744 \uC313\uB294 \uBAA8\uD5D8\uAC00 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u9760\u8C50\u5BCC\u8DE8\u754C\u5BE6\u6230\u8207\u7834\u5C40\u7D93\u9A57\u7D2F\u7A4D\u8EAB\u50F9\u7684\u5192\u96AA\u5BB6\u901A\u9053\u3002" }
  },
  {
    a: 10,
    b: 34,
    centers: ["g", "sacral"],
    name: { en: "Exploration (10-34)", ja: "\u63A2\u6C42\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (10\u201334)", ko: "\uD0D0\uAD6C \xB7 \uC2E0\uB150 \uCC44\uB110 (10\u201334)", zh: "\u63A2\u7D22\u4FE1\u5FF5\u901A\u9053 (10\u201334)" },
    desc: { en: "Unstoppable conviction when following what genuinely lights you up.", ja: "\u5FC3\u304B\u3089\u7D0D\u5F97\u3057\u305F\u9053\u3092\u9078\u3093\u3060\u3068\u304D\u3001\u8AB0\u306B\u3082\u6B62\u3081\u3089\u308C\u306A\u3044\u6301\u7D9A\u529B\u3092\u767A\u63EE\u3057\u307E\u3059\u3002", ko: "\uC9C4\uC2EC\uC73C\uB85C \uC88B\uC544\uD558\uB294 \uAE38\uC744 \uB530\uB97C \uB54C \uB204\uAD6C\uBCF4\uB2E4 \uB2E8\uB2E8\uD55C \uB3C5\uB9BD \uCD94\uC9C4\uB825\uC774 \uB098\uC640\uC694.", zh: "\u53EA\u8981\u505A\u81EA\u5DF1\u771F\u6B63\u71B1\u611B\u7684\u4E8B\uFF0C\u5C31\u6703\u7206\u767C\u9A5A\u4EBA\u7368\u7ACB\u7E8C\u822A\u529B\u3002" }
  },
  {
    a: 10,
    b: 57,
    centers: ["g", "spleen"],
    name: { en: "Perfected Form (10-57)", ja: "\u6D17\u7DF4\u3055\u308C\u305F\u5F62\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (10\u201357)", ko: "\uC644\uBCBD\uD55C \uD615\uD0DC \uCC44\uB110 (10\u201357)", zh: "\u5B8C\u7F8E\u5F62\u5F0F\u901A\u9053 (10\u201357)" },
    desc: { en: "Instinctive radar for aesthetics, environments, and survival elegance.", ja: "\u7A7A\u9593\u306E\u5FC3\u5730\u3088\u3055\u3084\u4EBA\u306E\u7A7A\u6C17\u3092\u77AC\u6642\u306B\u898B\u629C\u304F\u92ED\u3044\u5BE9\u7F8E\u773C\u3092\u5099\u3048\u3066\u3044\u307E\u3059\u3002", ko: "\uACF5\uAC04\uC758 \uBBF8\uAC10\uACFC \uC0AC\uB78C \uC0AC\uC774\uC758 \uAE30\uB958\uB97C \uBCF8\uB2A5\uC801\uC73C\uB85C \uC77D\uC5B4\uB0B4\uB294 \uAC10\uAC01\uC774 \uB6F0\uC5B4\uB098\uC694.", zh: "\u5C0D\u7A7A\u9593\u7F8E\u611F\u3001\u4EBA\u969B\u6C23\u5834\u8207\u5B89\u5168\u74B0\u5883\u6709\u6975\u654F\u92B3\u7684\u76F4\u89BA\u54C1\u9451\u529B\u3002" }
  },
  {
    a: 25,
    b: 51,
    centers: ["g", "heart"],
    name: { en: "Initiation (25-51)", ja: "\u30A4\u30CB\u30B7\u30A8\u30FC\u30B7\u30E7\u30F3\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (25\u201351)", ko: "\uAC1C\uCC99 \xB7 \uC774\uB2C8\uC2DC\uC5D0\uC774\uC158 \uCC44\uB110 (25\u201351)", zh: "\u767C\u8D77\u5148\u92D2\u901A\u9053 (25\u201351)" },
    desc: { en: "Fearless competitor who leaps first into uncharted territory.", ja: "\u672A\u958B\u62D3\u306E\u9818\u57DF\u3078\u81C6\u305B\u305A\u98DB\u3073\u8FBC\u307F\u3001\u6D41\u308C\u3092\u5207\u308A\u958B\u304F\u5148\u99C6\u8005\u306E\u30A8\u30CD\u30EB\u30AE\u30FC\u3067\u3059\u3002", ko: "\uBBF8\uC9C0\uC758 \uC601\uC5ED\uC5D0 \uAC00\uC7A5 \uBA3C\uC800 \uB6F0\uC5B4\uB4DC\uB294 \uACFC\uAC10\uD55C \uAC1C\uCC99\uC790 \uC5D0\uB108\uC9C0\uC608\uC694.", zh: "\u6562\u70BA\u4EBA\u5148\u3001\u9047\u5F37\u5247\u5F37\u7684\u7834\u51B0\u5148\u92D2\u901A\u9053\u3002" }
  },
  {
    a: 15,
    b: 5,
    centers: ["g", "sacral"],
    name: { en: "Rhythm (15-5)", ja: "\u30EA\u30BA\u30E0\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (15\u20135)", ko: "\uB9AC\uB4EC \xB7 \uD750\uB984 \uCC44\uB110 (15\u20135)", zh: "\u97FB\u5F8B\u7BC0\u594F\u901A\u9053 (15\u20135)" },
    desc: { en: "Magnetic personal rhythm that steadies everyone around you.", ja: "\u81EA\u5206\u306A\u308A\u306E\u5FC3\u5730\u3088\u3044\u751F\u6D3B\u30EA\u30BA\u30E0\u3092\u5B88\u308B\u307B\u3069\u3001\u597D\u6A5F\u3068\u826F\u7E01\u304C\u81EA\u7136\u306B\u5DE1\u308A\u307E\u3059\u3002", ko: "\uB098\uB9CC\uC758 \uAFB8\uC900\uD55C \uC0DD\uD65C \uB9AC\uB4EC\uC744 \uC9C0\uD0AC\uC218\uB85D \uC8FC\uBCC0\uACFC \uC6B4\uC758 \uD750\uB984\uC774 \uC548\uC815\uC801\uC73C\uB85C \uB530\uB77C\uC640\uC694.", zh: "\u53EA\u8981\u5B88\u4F4F\u81EA\u5DF1\u7684\u56FA\u5B9A\u4F5C\u606F\u8207\u7BC0\u594F\uFF0C\u904B\u6C23\u8207\u597D\u6A5F\u6703\u5C31\u6703\u81EA\u52D5\u9760\u650F\u3002" }
  },
  {
    a: 2,
    b: 14,
    centers: ["g", "sacral"],
    name: { en: "The Beat (2-14)", ja: "\u30D3\u30FC\u30C8\u30FB\u8CC7\u6E90\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (2\u201314)", ko: "\uBE44\uD2B8 \xB7 \uC790\uC6D0 \uCC3D\uC870 \uCC44\uB110 (2\u201314)", zh: "\u9470\u5319\u8CA1\u5BCC\u901A\u9053 (2\u201314)" },
    desc: { en: "Iconic direction-and-resources engine\u2014magnet for funding and right work.", ja: "\u6B63\u3057\u3044\u65B9\u5411\u306B\u4E57\u3063\u305F\u77AC\u9593\u3001\u8CC7\u91D1\u3084\u4ED5\u4E8B\u304C\u6B21\u3005\u3068\u96C6\u307E\u308B\u8C4A\u304B\u306A\u751F\u7523\u529B\u3067\u3059\u3002", ko: "\uB9DE\uB294 \uBC29\uD5A5\uC744 \uC7A1\uC73C\uBA74 \uC790\uAE08\uACFC \uAE30\uD68C\uAC00 \uC790\uC5F0\uC2A4\uB7FD\uAC8C \uBAA8\uC5EC\uB4DC\uB294 \uB300\uD45C\uC801\uC778 \uC7AC\uBB3C \uC5D4\uC9C4\uC774\uC5D0\uC694.", zh: "\u4EBA\u985E\u5716\u6700\u8457\u540D\u7684\u8CC7\u6E90\u8B8A\u73FE\u901A\u9053\u4E4B\u4E00\uFF1A\u9078\u5C0D\u65B9\u5411\u5C31\u6703\u6E90\u6E90\u4E0D\u65B7\u5438\u91D1\u3002" }
  },
  {
    a: 46,
    b: 29,
    centers: ["g", "sacral"],
    name: { en: "Discovery (46-29)", ja: "\u767A\u898B\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (46\u201329)", ko: "\uBC1C\uACAC \xB7 \uBAB0\uC785 \uCC44\uB110 (46\u201329)", zh: "\u767C\u73FE\u6295\u5165\u901A\u9053 (46\u201329)" },
    desc: { en: "Serendipity strikes when you commit wholeheartedly to the right cycle.", ja: "\u5FC3\u304B\u3089\u60F9\u304B\u308C\u308B\u4F53\u9A13\u306B\u5168\u8EAB\u3067\u5411\u304D\u5408\u3046\u307B\u3069\u3001\u601D\u3044\u304C\u3051\u306A\u3044\u5E78\u904B\u306B\u6075\u307E\u308C\u307E\u3059\u3002", ko: "\uC9C4\uC2EC\uC73C\uB85C \uB04C\uB9AC\uB294 \uC77C\uC5D0 \uC628\uC804\uD788 \uBAB0\uC785\uD560 \uB54C \uB73B\uBC16\uC758 \uD589\uC6B4\uACFC \uAE30\uD68C\uAC00 \uC5F4\uB824\uC694.", zh: "\u53EA\u8981\u7B54\u61C9\u771F\u6B63\u5FC3\u52D5\u7684\u9805\u76EE\uFF0C\u5C31\u6703\u5728\u904E\u7A0B\u4E2D\u649E\u898B\u610F\u5916\u597D\u904B\u3002" }
  },
  {
    a: 26,
    b: 44,
    centers: ["heart", "spleen"],
    name: { en: "Surrender (26-44)", ja: "\u30C8\u30E9\u30F3\u30B9\u30DF\u30C3\u30BF\u30FC\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (26\u201344)", ko: "\uC804\uB2EC \xB7 \uD611\uC0C1 \uCC44\uB110 (26\u201344)", zh: "\u5546\u696D\u8AC7\u5224\u901A\u9053 (26\u201344)" },
    desc: { en: "Master closer and dealmaker who spots market value instantly.", ja: "\u5E02\u5834\u304C\u6C42\u3081\u308B\u4FA1\u5024\u3092\u55C5\u304E\u5206\u3051\u3001\u7684\u78BA\u306A\u63D0\u6848\u3067\u6210\u7D04\u3078\u5C0E\u304F\u5546\u624D\u3067\u3059\u3002", ko: "\uC2DC\uC7A5\uC758 \uB2C8\uC988\uB97C \uB2E8\uBC88\uC5D0 \uD3EC\uCC29\uD574 \uC124\uB4DD\uACFC \uACC4\uC57D\uC744 \uC774\uB04C\uC5B4\uB0B4\uB294 \uD0C1\uC6D4\uD55C \uC0C1\uC7AC\uC608\uC694.", zh: "\u9802\u7D1A\u92B7\u552E\u3001\u54C1\u724C\u5305\u88DD\u8207\u5546\u696D\u8AC7\u5224\u901A\u9053\uFF0C\u80FD\u7CBE\u6E96\u55C5\u5230\u5E02\u5834\u8CB7\u55AE\u9EDE\u3002" }
  },
  {
    a: 40,
    b: 37,
    centers: ["heart", "solar_plexus"],
    name: { en: "Community (40-37)", ja: "\u30B3\u30DF\u30E5\u30CB\u30C6\u30A3\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (40\u201337)", ko: "\uCEE4\uBBA4\uB2C8\uD2F0 \xB7 \uC2E0\uB8B0 \uACC4\uC57D \uCC44\uB110 (40\u201337)", zh: "\u793E\u7FA4\u5951\u7D04\u901A\u9053 (40\u201337)" },
    desc: { en: "Builds fiercely loyal teams and family bonds based on fair exchange.", ja: "\u516C\u6B63\u306A\u7D04\u675F\u3068\u4FE1\u983C\u3092\u571F\u53F0\u306B\u3001\u7D50\u675F\u306E\u56FA\u3044\u30C1\u30FC\u30E0\u3084\u5BB6\u5EAD\u3092\u7BC9\u304D\u307E\u3059\u3002", ko: "\uACF5\uC815\uD55C \uC57D\uC18D\uACFC \uC2E0\uC758\uB97C \uBC14\uD0D5\uC73C\uB85C \uB048\uB048\uD55C \uD300\uACFC \uACF5\uB3D9\uCCB4\uB97C \uB9CC\uB4DC\uB294 \uC911\uC2EC\uCD95\uC774\uC5D0\uC694.", zh: "\u91CD\u627F\u8AFE\u3001\u8B1B\u516C\u5E73\u7684\u793E\u7FA4\u8207\u5408\u4F5C\u6838\u5FC3\uFF0C\u64C5\u9577\u6253\u9020\u9AD8\u5FE0\u8AA0\u5708\u5C64\u3002" }
  },
  {
    a: 34,
    b: 57,
    centers: ["sacral", "spleen"],
    name: { en: "Power (34-57)", ja: "\u30D1\u30EF\u30FC\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (34\u201357)", ko: "\uD30C\uC6CC \xB7 \uC9C1\uAD00 \uC2E4\uD589 \uCC44\uB110 (34\u201357)", zh: "\u539F\u529B\u76F4\u89BA\u901A\u9053 (34\u201357)" },
    desc: { en: "Raw intuitive stamina to act decisively under pressure.", ja: "\u4ED9\u9AA8\u306E\u6301\u4E45\u529B\u3068\u76F4\u611F\u306E\u92ED\u3055\u304C\u565B\u307F\u5408\u3044\u3001\u9006\u5883\u3067\u3082\u8FF7\u308F\u305A\u52D5\u3051\u308B\u5F37\u3055\u3067\u3059\u3002", ko: "\uCC9C\uACE8\uC758 \uC9C0\uAD6C\uB825\uACFC \uBE44\uC7A5\uC758 \uC9C1\uAD00\uC774 \uACB0\uD569\uD574 \uC555\uBC15 \uC18D\uC5D0\uC11C\uB3C4 \uBBFC\uCCA9\uD558\uAC8C \uB3CC\uD30C\uD574\uC694.", zh: "\u7D50\u5408\u85A6\u9AA8\u7E8C\u822A\u8207\u76F4\u89BA\u654F\u92B3\u7684\u7368\u7ACB\u5F37\u8005\u901A\u9053\u3002" }
  },
  {
    a: 59,
    b: 6,
    centers: ["sacral", "solar_plexus"],
    name: { en: "Intimacy (59-6)", ja: "\u89AA\u5BC6\u3055\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (59\u20136)", ko: "\uCE5C\uBC00\uAC10 \xB7 \uAD00\uACC4 \uB3CC\uD30C \uCC44\uB110 (59\u20136)", zh: "\u89AA\u5BC6\u7834\u51B0\u901A\u9053 (59\u20136)" },
    desc: { en: "Dissolves strangers' armor rapidly\u2014deep relational and creative fertility.", ja: "\u521D\u5BFE\u9762\u306E\u58C1\u3092\u81EA\u7136\u306B\u6EB6\u304B\u3057\u3001\u6DF1\u3044\u4FE1\u983C\u95A2\u4FC2\u3084\u5275\u9020\u7684\u306A\u7E01\u3092\u751F\u307F\u51FA\u3057\u307E\u3059\u3002", ko: "\uCD08\uBA74\uC758 \uC5B4\uC0C9\uD568\uC744 \uBE60\uB974\uAC8C \uD5C8\uBB3C\uACE0 \uAE4A\uC740 \uC720\uB300\uC640 \uCC3D\uC870\uC801 \uD611\uC5C5\uC744 \uC774\uB04C\uC5B4\uB0B4\uC694.", zh: "\u5929\u751F\u6253\u7834\u793E\u4EA4\u9694\u95A1\u7684\u89AA\u5BC6\u78C1\u9435\uFF0C\u6975\u6613\u5EFA\u7ACB\u6DF1\u5EA6\u4FE1\u4EFB\u5408\u4F5C\u8207\u611F\u60C5\u3002" }
  },
  {
    a: 50,
    b: 27,
    centers: ["spleen", "sacral"],
    name: { en: "Preservation (50-27)", ja: "\u4FDD\u8B77\u30FB\u80B2\u6210\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (50\u201327)", ko: "\uBCF4\uD638 \xB7 \uC591\uC721 \uCC44\uB110 (50\u201327)", zh: "\u5B88\u8B77\u6ECB\u990A\u901A\u9053 (50\u201327)" },
    desc: { en: "Values-driven guardian who builds enduring ecosystems and teams.", ja: "\u78BA\u304B\u306A\u4FA1\u5024\u89B3\u3067\u30C1\u30FC\u30E0\u3084\u5927\u5207\u306A\u4EBA\u3092\u5B88\u308A\u80B2\u3066\u308B\u3001\u983C\u3082\u3057\u3044\u5F8C\u898B\u4EBA\u8CC7\u8CEA\u3067\u3059\u3002", ko: "\uBD84\uBA85\uD55C \uAC00\uCE58\uAD00\uACFC \uCC45\uC784\uAC10\uC73C\uB85C \uD300\uACFC \uC18C\uC911\uD55C \uC0AC\uB78C\uB4E4\uC744 \uC9C0\uCF1C\uB0B4\uB294 \uC218\uD638\uC790\uC608\uC694.", zh: "\u6975\u5177\u8CAC\u4EFB\u611F\u8207\u50F9\u503C\u89C0\u5E95\u7DDA\u7684\u5B88\u8B77\u8005\uFF0C\u9069\u5408\u5E36\u5718\u968A\u6216\u505A\u9577\u9752\u54C1\u724C\u3002" }
  },
  {
    a: 32,
    b: 54,
    centers: ["spleen", "root"],
    name: { en: "Transformation (32-54)", ja: "\u5909\u5BB9\u30FB\u91CE\u5FC3\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (32\u201354)", ko: "\uBCC0\uD601 \xB7 \uC57C\uB9DD \uCC44\uB110 (32\u201354)", zh: "\u86FB\u8B8A\u91CE\u5FC3\u901A\u9053 (32\u201354)" },
    desc: { en: "Shrewd ambition that spots winning projects and climbs steadily.", ja: "\u4F38\u3073\u308B\u6848\u4EF6\u3092\u898B\u629C\u304F\u55C5\u899A\u3068\u5411\u4E0A\u5FC3\u3067\u3001\u7740\u5B9F\u306B\u30B9\u30C6\u30FC\u30B8\u3092\u4E0A\u3052\u3066\u3044\u304D\u307E\u3059\u3002", ko: "\uC131\uACF5\uD560 \uAE30\uD68C\uB97C \uC54C\uC544\uBCF4\uB294 \uC548\uBAA9\uACFC \uC131\uC2E4\uD55C \uCD94\uC9C4\uB825\uC73C\uB85C \uB2E8\uACC4\uB97C \uB04C\uC5B4\uC62C\uB824\uC694.", zh: "\u6975\u5177\u5546\u696D\u55C5\u89BA\u8207\u968E\u7D1A\u8E8D\u5347\u91CE\u5FC3\u7684\u5BE6\u5E79\u86FB\u8B8A\u901A\u9053\u3002" }
  },
  {
    a: 28,
    b: 38,
    centers: ["spleen", "root"],
    name: { en: "Struggle (28-38)", ja: "\u596E\u95D8\u30FB\u610F\u7FA9\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (28\u201338)", ko: "\uBD84\uD22C \xB7 \uC758\uBBF8 \uCD94\uAD6C \uCC44\uB110 (28\u201338)", zh: "\u6297\u722D\u610F\u7FA9\u901A\u9053 (28\u201338)" },
    desc: { en: "Refuses meaningless work; finds immense grit for a worthy cause.", ja: "\u610F\u5473\u306E\u3042\u308B\u6311\u6226\u306B\u306F\u9A5A\u304F\u3079\u304D\u7C98\u308A\u5F37\u3055\u3092\u767A\u63EE\u3057\u3001\u9006\u98A8\u3055\u3048\u529B\u306B\u5909\u3048\u307E\u3059\u3002", ko: "\uAC00\uCE58 \uC788\uB294 \uBAA9\uD45C\uB97C \uCC3E\uC73C\uBA74 \uB204\uAD6C\uBCF4\uB2E4 \uAC15\uD55C \uB69D\uC2EC\uC73C\uB85C \uC5ED\uACBD\uC744 \uB3CC\uD30C\uD558\uB294 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u62D2\u7D55\u7121\u610F\u7FA9\u5167\u6372\uFF0C\u53EA\u8981\u627E\u5230\u503C\u5F97\u62FC\u547D\u7684\u76EE\u6A19\u5C31\u6703\u8D8A\u6230\u8D8A\u52C7\u3002" }
  },
  {
    a: 18,
    b: 58,
    centers: ["spleen", "root"],
    name: { en: "Judgment (18-58)", ja: "\u6539\u5584\u30FB\u5BE9\u7F8E\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (18\u201358)", ko: "\uAC1C\uC120 \xB7 \uC644\uC131\uB3C4 \uCC44\uB110 (18\u201358)", zh: "\u6311\u5254\u512A\u5316\u901A\u9053 (18\u201358)" },
    desc: { en: "Spotted flaw-fixer who turns rough drafts into world-class quality.", ja: "\u6539\u5584\u70B9\u3092\u77AC\u6642\u306B\u898B\u3064\u3051\u51FA\u3057\u3001\u4ED5\u7D44\u307F\u3084\u4F5C\u54C1\u306E\u54C1\u8CEA\u3092\u4E00\u6BB5\u4E0A\u3078\u5F15\u304D\u4E0A\u3052\u307E\u3059\u3002", ko: "\uBD80\uC871\uD55C \uC810\uC744 \uB2E8\uBC88\uC5D0 \uCC3E\uC544\uB0B4 \uC11C\uBE44\uC2A4\uC640 \uACB0\uACFC\uBB3C\uC758 \uC644\uC131\uB3C4\uB97C \uB192\uC774\uB294 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u5929\u751F\u7684\u7522\u54C1\u9AD4\u9A57\u5B98\u8207\u7D50\u69CB\u512A\u5316\u5E2B\uFF0C\u4E00\u773C\u770B\u51FA\u54EA\u88E1\u53EF\u4EE5\u5347\u7D1A\u3002" }
  },
  {
    a: 42,
    b: 53,
    centers: ["sacral", "root"],
    name: { en: "Maturation (42-53)", ja: "\u6210\u719F\u30B5\u30A4\u30AF\u30EB\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (42\u201353)", ko: "\uC131\uC219 \xB7 \uC644\uACB0 \uC8FC\uAE30 \uCC44\uB110 (42\u201353)", zh: "\u6210\u719F\u9031\u671F\u901A\u9053 (42\u201353)" },
    desc: { en: "Masters complete start-to-finish cycles that compound into wisdom.", ja: "\u59CB\u307E\u308A\u304B\u3089\u5B8C\u4E86\u307E\u3067\u3092\u4E00\u8CAB\u3057\u3066\u3084\u308A\u629C\u304F\u3053\u3068\u3067\u3001\u5927\u304D\u306A\u8907\u5229\u6210\u679C\u3092\u751F\u307F\u307E\u3059\u3002", ko: "\uC2DC\uC791\uD55C \uC77C\uC744 \uB05D\uAE4C\uC9C0 \uC644\uACB0 \uC9C0\uC73C\uBA74\uC11C \uACBD\uD5D8\uACFC \uC131\uACFC\uB97C \uBCF5\uB9AC\uB85C \uC313\uC544 \uAC00\uB294 \uD798\uC774\uC5D0\uC694.", zh: "\u91CD\u8996\u5B8C\u6574\u6536\u5C3E\u7684\u8907\u5229\u578B\u901A\u9053\uFF1A\u4E00\u4EF6\u5C0D\u7684\u4E8B\u5F9E\u982D\u505A\u5230\u5C3E\u5C31\u80FD\u5927\u6210\u3002" }
  },
  {
    a: 3,
    b: 60,
    centers: ["sacral", "root"],
    name: { en: "Mutation (3-60)", ja: "\u7A81\u7136\u5909\u7570\u30FB\u9769\u65B0\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (3\u201360)", ko: "\uBCC0\uC774 \xB7 \uD601\uC2E0 \uCC44\uB110 (3\u201360)", zh: "\u7A81\u8B8A\u5275\u65B0\u901A\u9053 (3\u201360)" },
    desc: { en: "Brings sudden creative breakthroughs after quiet incubation.", ja: "\u9759\u304B\u306A\u505C\u6EDE\u671F\u306E\u3042\u3068\u306B\u3001\u65B0\u3057\u3044\u5E38\u8B58\u3092\u751F\u307F\u51FA\u3059\u98DB\u8E8D\u304C\u8A2A\u308C\u308B\u9769\u65B0\u8EF8\u3067\u3059\u3002", ko: "\uC870\uC6A9\uD55C \uC219\uC131\uAE30\uB97C \uAC70\uCE5C \uB4A4 \uD55C\uC21C\uAC04\uC5D0 \uC0C8\uB85C\uC6B4 \uB3CC\uD30C\uAD6C\uB97C \uC5EC\uB294 \uD601\uC2E0 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u6B77\u7D93\u6C89\u6F5B\u5F8C\u6703\u7A81\u7136\u5F15\u7206\u5168\u65B0\u79E9\u5E8F\u7684\u5275\u65B0\u7A81\u8B8A\u901A\u9053\u3002" }
  },
  {
    a: 9,
    b: 52,
    centers: ["sacral", "root"],
    name: { en: "Concentration (9-52)", ja: "\u96C6\u4E2D\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (9\u201352)", ko: "\uC9D1\uC911 \xB7 \uBAB0\uC785 \uC815\uB825 \uCC44\uB110 (9\u201352)", zh: "\u5C08\u6CE8\u5B9A\u529B\u901A\u9053 (9\u201352)" },
    desc: { en: "Laser-focused deep work engine that outlasts scattered competitors.", ja: "\u4E00\u3064\u306E\u9818\u57DF\u3078\u8170\u3092\u636E\u3048\u3066\u6DF1\u304F\u96C6\u4E2D\u3057\u3001\u9AD8\u3044\u5C02\u9580\u6027\u3092\u78BA\u7ACB\u3067\u304D\u308B\u5B9A\u529B\u3067\u3059\u3002", ko: "\uAE4A\uC740 \uBAB0\uC785\uB825\uACFC \uD754\uB4E4\uB9AC\uC9C0 \uC54A\uB294 \uC9C0\uAD6C\uB825\uC73C\uB85C \uACE0\uB09C\uB3C4 \uC804\uBB38\uC131\uC744 \uC644\uC131\uD558\uB294 \uD798\uC774\uC5D0\uC694.", zh: "\u8D85\u5F37\u6DF1\u5EA6\u5C08\u6CE8\u8207\u5B9A\u529B\u901A\u9053\uFF0C\u80FD\u628A\u4E00\u9805\u9AD8\u9580\u6ABB\u6280\u85DD\u505A\u5230\u6975\u81F4\u3002" }
  },
  {
    a: 19,
    b: 49,
    centers: ["root", "solar_plexus"],
    name: { en: "Synthesis (19-49)", ja: "\u7D71\u5408\u30FB\u5171\u9CF4\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (19\u201349)", ko: "\uD1B5\uD569 \xB7 \uAC10\uC218\uC131 \uCC44\uB110 (19\u201349)", zh: "\u654F\u611F\u5171\u9CF4\u901A\u9053 (19\u201349)" },
    desc: { en: "Deeply attuned to relational needs and principled loyalty.", ja: "\u5927\u5207\u306A\u4EBA\u306E\u5909\u5316\u306B\u654F\u611F\u306B\u6C17\u3065\u304D\u3001\u539F\u5247\u3068\u8AA0\u610F\u3092\u3082\u3063\u3066\u7D46\u3092\u5B88\u308A\u307E\u3059\u3002", ko: "\uC8FC\uBCC0 \uC0AC\uB78C\uC758 \uD544\uC694\uC640 \uAC10\uC815\uC5D0 \uBBFC\uAC10\uD558\uAC8C \uACF5\uAC10\uD558\uBA70 \uC6D0\uCE59\uACFC \uC2E0\uC758\uB97C \uC9C0\uCF1C\uC694.", zh: "\u5C0D\u8EAB\u908A\u4EBA\u7684\u60C5\u7DD2\u8207\u9700\u6C42\u9AD8\u5EA6\u654F\u611F\uFF0C\u91CD\u539F\u5247\u3001\u8B1B\u627F\u8AFE\u3002" }
  },
  {
    a: 39,
    b: 55,
    centers: ["root", "solar_plexus"],
    name: { en: "Emoting (39-55)", ja: "\u611F\u60C5\u8868\u73FE\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (39\u201355)", ko: "\uAC10\uC815 \uD48D\uC694 \xB7 \uCC3D\uC791 \uCC44\uB110 (39\u201355)", zh: "\u60C5\u7DD2\u8C50\u76DB\u901A\u9053 (39\u201355)" },
    desc: { en: "Rich creative spirit whose emotional waves fuel art and passion.", ja: "\u8C4A\u304B\u306A\u611F\u60C5\u306E\u6CE2\u304C\u305D\u306E\u307E\u307E\u82B8\u8853\u6027\u3084\u72EC\u5275\u7684\u306A\u60C5\u71B1\u306E\u6E90\u6CC9\u3068\u306A\u308A\u307E\u3059\u3002", ko: "\uD48D\uBD80\uD55C \uAC10\uC815\uC758 \uD30C\uB3C4\uAC00 \uC608\uC220\uC801 \uC601\uAC10\uACFC \uC5F4\uC815\uC801\uC778 \uCC3D\uC791\uC758 \uC6D0\uB3D9\uB825\uC774 \uB3FC\uC694.", zh: "\u60C5\u611F\u6FC3\u5EA6\u8207\u5275\u610F\u7206\u767C\u529B\u6975\u5F37\uFF0C\u61C2\u5F97\u9806\u61C9\u60C5\u7DD2\u6CE2\u5CF0\u6700\u80FD\u51FA\u795E\u4F5C\u3002" }
  },
  {
    a: 41,
    b: 30,
    centers: ["root", "solar_plexus"],
    name: { en: "Recognition (41-30)", ja: "\u8A8D\u8B58\u30FB\u5922\u306E\u30C1\u30E3\u30F3\u30CD\u30EB (41\u201330)", ko: "\uC778\uC2DD \xB7 \uBE44\uC804 \uC5F4\uB9DD \uCC44\uB110 (41\u201330)", zh: "\u5922\u60F3\u9AD4\u9A57\u901A\u9053 (41\u201330)" },
    desc: { en: "Sparked by vivid imagination and intense desire for new horizons.", ja: "\u9BAE\u3084\u304B\u306A\u60F3\u50CF\u529B\u3068\u672A\u77E5\u3078\u306E\u61A7\u308C\u304C\u3001\u5468\u56F2\u3092\u5DFB\u304D\u8FBC\u3080\u65B0\u3057\u3044\u4F53\u9A13\u3092\u62D3\u304D\u307E\u3059\u3002", ko: "\uC0DD\uC0DD\uD55C \uC0C1\uC0C1\uB825\uACFC \uC0C8\uB85C\uC6B4 \uACBD\uD5D8\uC5D0 \uB300\uD55C \uC5F4\uB9DD\uC73C\uB85C \uBCC0\uD654\uB97C \uC774\uB044\uB294 \uCC44\uB110\uC774\uC5D0\uC694.", zh: "\u60F3\u50CF\u529B\u8207\u71B1\u60C5\u9EDE\u71C3\u6A5F\uFF0C\u5C0D\u672A\u4F86\u9858\u666F\u7684\u6E34\u671B\u80FD\u5E36\u52D5\u6574\u5834\u8B8A\u9769\u3002" }
  }
];
var PROFILE_NAMES = {
  "1/3": { en: "1/3 Investigator / Martyr", ja: "1/3 \u7814\u7A76\u8005\uFF0F\u5B9F\u9A13\u8005\uFF08\u57FA\u790E\u63A2\u7A76\uFF0B\u5B9F\u8DF5\u691C\u8A3C\uFF09", ko: "1/3 \uD0D0\uAD6C\uC790 / \uC21C\uAD50\uC790 (\uAE4A\uC740 \uD0D0\uAD6C + \uC2E4\uC804 \uC2E4\uD5D8)", zh: "1/3 \u63A2\u7A76\u8005\uFF0F\u70C8\u58EB\uFF08\u6DF1\u6316\u5E95\u5C64\uFF0B\u5BE6\u6230\u8A66\u932F\uFF09" },
  "1/4": { en: "1/4 Investigator / Opportunist", ja: "1/4 \u7814\u7A76\u8005\uFF0F\u6A5F\u4F1A\u4E3B\u7FA9\u8005\uFF08\u5C02\u9580\u57FA\u76E4\uFF0B\u4EBA\u8108\u5C55\u958B\uFF09", ko: "1/4 \uD0D0\uAD6C\uC790 / \uAE30\uD68C\uC8FC\uC758\uC790 (\uC804\uBB38 \uAE30\uBC18 + \uC2E0\uB8B0 \uC778\uB9E5)", zh: "1/4 \u63A2\u7A76\u8005\uFF0F\u6A5F\u6703\u4E3B\u7FA9\u8005\uFF08\u5C08\u696D\u6253\u5E95\uFF0B\u5708\u5C64\u8B8A\u73FE\uFF09" },
  "2/4": { en: "2/4 Hermit / Opportunist", ja: "2/4 \u96A0\u8005\uFF0F\u6A5F\u4F1A\u4E3B\u7FA9\u8005\uFF08\u5929\u6027\u306E\u624D\u80FD\uFF0B\u4FE1\u983C\u30CD\u30C3\u30C8\u30EF\u30FC\u30AF\uFF09", ko: "2/4 \uC740\uB454\uC790 / \uAE30\uD68C\uC8FC\uC758\uC790 (\uD0C0\uACE0\uB09C \uC7AC\uB2A5 + \uC778\uB9E5 \uD638\uCD9C)", zh: "2/4 \u96B1\u58EB\uFF0F\u6A5F\u6703\u4E3B\u7FA9\u8005\uFF08\u5929\u751F\u624D\u83EF\uFF0B\u4EBA\u8108\u53EC\u559A\uFF09" },
  "2/5": { en: "2/5 Hermit / Heretic", ja: "2/5 \u96A0\u8005\uFF0F\u7570\u7AEF\u8005\uFF08\u4E00\u4EBA\u306E\u5145\u96FB\uFF0B\u8AB2\u984C\u89E3\u6C7A\u306E\u5207\u308A\u672D\uFF09", ko: "2/5 \uC740\uB454\uC790 / \uC774\uB2E8\uC790 (\uD63C\uC790\uB9CC\uC758 \uCDA9\uC804 + \uC2E4\uC804 \uD574\uACB0\uC0AC)", zh: "2/5 \u96B1\u58EB\uFF0F\u7570\u7AEF\u8005\uFF08\u7368\u8655\u5145\u96FB\uFF0B\u89E3\u6C7A\u5927\u554F\u984C\u7684\u6551\u706B\u968A\u9577\uFF09" },
  "3/5": { en: "3/5 Martyr / Heretic", ja: "3/5 \u5B9F\u9A13\u8005\uFF0F\u7570\u7AEF\u8005\uFF08\u5B9F\u8DF5\u77E5\uFF0B\u983C\u3089\u308C\u308B\u554F\u984C\u89E3\u6C7A\u8005\uFF09", ko: "3/5 \uC21C\uAD50\uC790 / \uC774\uB2E8\uC790 (\uC2E4\uC804 \uC2DC\uD589\uCC29\uC624 + \uB3CC\uD30C\uAD6C \uC804\uBB38\uAC00)", zh: "3/5 \u70C8\u58EB\uFF0F\u7570\u7AEF\u8005\uFF08\u5BE6\u6230\u8E29\u5751\u738B\uFF0B\u9AD8\u5BA2\u55AE\u7834\u5C40\u9867\u554F\uFF09" },
  "3/6": { en: "3/6 Martyr / Role Model", ja: "3/6 \u5B9F\u9A13\u8005\uFF0F\u30ED\u30FC\u30EB\u30E2\u30C7\u30EB\uFF0830\u6B73\u524D\u306E\u5B9F\u8DF5\u2192\u4E2D\u76E4\u4EE5\u964D\u306E\u6210\u719F\uFF09", ko: "3/6 \uC21C\uAD50\uC790 / \uB864\uBAA8\uB378 (\uCD08\uBC18 \uC2E4\uD5D8 \u2192 \uC911\uBC18 \uC774\uD6C4 \uC131\uC219 \uB3C4\uC57D)", zh: "3/6 \u70C8\u58EB\uFF0F\u4EBA\u751F\u5178\u7BC4\uFF0830\u6B72\u524D\u760B\u72C2\u5BE6\u9A57\uFF0C30\u6B72\u5F8C\u767B\u9AD8\u6536\u5272\uFF09" },
  "4/6": { en: "4/6 Opportunist / Role Model", ja: "4/6 \u6A5F\u4F1A\u4E3B\u7FA9\u8005\uFF0F\u30ED\u30FC\u30EB\u30E2\u30C7\u30EB\uFF08\u4EBA\u8108\u306E\u4FE1\u983C\uFF0B\u5927\u5668\u6669\u6210\uFF09", ko: "4/6 \uAE30\uD68C\uC8FC\uC758\uC790 / \uB864\uBAA8\uB378 (\uC2E0\uB8B0 \uC778\uB9E5 + \uB300\uAE30\uB9CC\uC131\uD615 \uAD8C\uC704)", zh: "4/6 \u6A5F\u6703\u4E3B\u7FA9\u8005\uFF0F\u4EBA\u751F\u5178\u7BC4\uFF08\u9AD8\u4FE1\u4EFB\u4EBA\u8108\uFF0B\u4E2D\u5E74\u5F8C\u5927\u5668\u665A\u6210\uFF09" },
  "4/1": { en: "4/1 Opportunist / Investigator", ja: "4/1 \u6A5F\u4F1A\u4E3B\u7FA9\u8005\uFF0F\u7814\u7A76\u8005\uFF08\u5E0C\u5C11\u306A\u56FA\u5B9A\u8ECC\u9053\u306E\u5C02\u9580\u6D3E\uFF09", ko: "4/1 \uAE30\uD68C\uC8FC\uC758\uC790 / \uD0D0\uAD6C\uC790 (\uD76C\uADC0\uD55C \uACE0\uC815 \uADA4\uB3C4 \uC804\uBB38\uAC00)", zh: "4/1 \u6A5F\u6703\u4E3B\u7FA9\u8005\uFF0F\u63A2\u7A76\u8005\uFF08\u6975\u7A00\u6709\u7684\u56FA\u5B9A\u8ECC\u9053\u5C08\u7CBE\u8005\uFF09" },
  "5/1": { en: "5/1 Heretic / Investigator", ja: "5/1 \u7570\u7AEF\u8005\uFF0F\u7814\u7A76\u8005\uFF08\u78BA\u304B\u306A\u88CF\u4ED8\u3051\u3092\u6301\u3064\u5B9F\u8DF5\u30A2\u30C9\u30D0\u30A4\u30B6\u30FC\uFF09", ko: "5/1 \uC774\uB2E8\uC790 / \uD0D0\uAD6C\uC790 (\uD0C4\uD0C4\uD55C \uADFC\uAC70\uB97C \uAC16\uCD98 \uD574\uACB0\uC0AC \uAD8C\uC704)", zh: "5/1 \u7570\u7AEF\u8005\uFF0F\u63A2\u7A76\u8005\uFF08\u81EA\u5E36\u5149\u74B0\u7684\u5BE6\u6230\u89E3\u984C\u6B0A\u5A01\uFF09" },
  "5/2": { en: "5/2 Heretic / Hermit", ja: "5/2 \u7570\u7AEF\u8005\uFF0F\u96A0\u8005\uFF08\u63A7\u3048\u3081\u306A\u304C\u3089\u671F\u5F85\u3092\u96C6\u3081\u308B\u5B9F\u529B\u6D3E\uFF09", ko: "5/2 \uC774\uB2E8\uC790 / \uC740\uB454\uC790 (\uC870\uC6A9\uD558\uC9C0\uB9CC \uBB34\uB300\uC5D0 \uBD88\uB824 \uB098\uAC00\uB294 \uC2E4\uB825\uD30C)", zh: "5/2 \u7570\u7AEF\u8005\uFF0F\u96B1\u58EB\uFF08\u4F4E\u8ABF\u537B\u7E3D\u88AB\u63A8\u4E0A\u821E\u53F0\u7684\u5BE6\u529B\u6D3E\uFF09" },
  "6/2": { en: "6/2 Role Model / Hermit", ja: "6/2 \u30ED\u30FC\u30EB\u30E2\u30C7\u30EB\uFF0F\u96A0\u8005\uFF083\u6BB5\u968E\u3067\u6DF1\u307E\u308B\u9759\u304B\u306A\u6A29\u5A01\uFF09", ko: "6/2 \uB864\uBAA8\uB378 / \uC740\uB454\uC790 (3\uB2E8\uACC4 \uC131\uC219\uC73C\uB85C \uAE4A\uC5B4\uC9C0\uB294 \uB9AC\uB354\uC2ED)", zh: "6/2 \u4EBA\u751F\u5178\u7BC4\uFF0F\u96B1\u58EB\uFF08\u4E09\u968E\u6BB5\u9032\u5316\uFF0C\u8D8A\u5F80\u5F8C\u8D8A\u5F9E\u5BB9\u6B0A\u5A01\uFF09" },
  "6/3": { en: "6/3 Role Model / Martyr", ja: "6/3 \u30ED\u30FC\u30EB\u30E2\u30C7\u30EB\uFF0F\u5B9F\u9A13\u8005\uFF08\u751F\u6DAF\u30A2\u30C3\u30D7\u30C7\u30FC\u30C8\u3057\u7D9A\u3051\u308B\u5B9F\u8DF5\u5BB6\uFF09", ko: "6/3 \uB864\uBAA8\uB378 / \uC21C\uAD50\uC790 (\uD3C9\uC0DD \uC9C4\uD654\uD558\uB294 \uD604\uC7A5 \uBA58\uD1A0)", zh: "6/3 \u4EBA\u751F\u5178\u7BC4\uFF0F\u70C8\u58EB\uFF08\u7D42\u8EAB\u8FED\u4EE3\u7684\u8DE8\u754C\u5BE6\u6230\u5C0E\u5E2B\uFF09" }
};
var CENTER_NAMES = {
  head: { en: "Head", ja: "\u30D8\u30C3\u30C9\u30BB\u30F3\u30BF\u30FC", ko: "\uD5E4\uB4DC \uC13C\uD130", zh: "\u982D\u9802\u4E2D\u5FC3" },
  ajna: { en: "Ajna", ja: "\u30A2\u30B8\u30E5\u30CA\u30BB\u30F3\u30BF\u30FC", ko: "\uC544\uC988\uB098 \uC13C\uD130", zh: "\u908F\u8F2F\u4E2D\u5FC3" },
  throat: { en: "Throat", ja: "\u30B9\u30ED\u30FC\u30C8\u30BB\u30F3\u30BF\u30FC", ko: "\uBAA9(\uC2A4\uB85C\uD2B8) \uC13C\uD130", zh: "\u5589\u56A8\u4E2D\u5FC3" },
  g: { en: "G Center", ja: "G\u30BB\u30F3\u30BF\u30FC\uFF08\u65B9\u5411\u3068\u611B\uFF09", ko: "G\uC13C\uD130 (\uBC29\uD5A5\uACFC \uC0AC\uB791)", zh: "G \u4E2D\u5FC3\uFF08\u65B9\u5411\u8207\u611B\uFF09" },
  heart: { en: "Heart / Ego", ja: "\u30CF\u30FC\u30C8\uFF08\u30A8\u30B4\uFF09\u30BB\u30F3\u30BF\u30FC", ko: "\uC5D0\uACE0(\uD558\uD2B8) \uC13C\uD130", zh: "\u610F\u5FD7\u529B\u4E2D\u5FC3" },
  spleen: { en: "Spleen", ja: "\u813E\u81D3\u30BB\u30F3\u30BF\u30FC", ko: "\uBE44\uC7A5(\uC9C1\uAD00) \uC13C\uD130", zh: "\u76F4\u89BA\u4E2D\u5FC3" },
  solar_plexus: { en: "Solar Plexus", ja: "\u592A\u967D\u795E\u7D4C\u53E2\uFF08\u611F\u60C5\uFF09\u30BB\u30F3\u30BF\u30FC", ko: "\uAC10\uC815(\uD0DC\uC591\uC2E0\uACBD\uCD1D) \uC13C\uD130", zh: "\u60C5\u7DD2\u4E2D\u5FC3" },
  sacral: { en: "Sacral", ja: "\u4ED9\u9AA8\u30BB\u30F3\u30BF\u30FC", ko: "\uCC9C\uACE8 \uC13C\uD130", zh: "\u85A6\u9AA8\u4E2D\u5FC3" },
  root: { en: "Root", ja: "\u30EB\u30FC\u30C8\u30BB\u30F3\u30BF\u30FC", ko: "\uB8E8\uD2B8 \uC13C\uD130", zh: "\u6839\u90E8\u4E2D\u5FC3" }
};
var BODY_LABELS = {
  Sun: { en: "Sun", ja: "\u592A\u967D", ko: "\uD0DC\uC591", zh: "\u592A\u967D" },
  Earth: { en: "Earth", ja: "\u5730\u7403", ko: "\uC9C0\uAD6C", zh: "\u5730\u7403" },
  "North Node": { en: "North Node", ja: "\u30CE\u30FC\u30B9\u30CE\u30FC\u30C9", ko: "\uB178\uC2A4\uB178\uB4DC", zh: "\u5317\u4EA4\u9EDE" },
  "South Node": { en: "South Node", ja: "\u30B5\u30A6\u30B9\u30CE\u30FC\u30C9", ko: "\uC0AC\uC6B0\uC2A4\uB178\uB4DC", zh: "\u5357\u4EA4\u9EDE" },
  Moon: { en: "Moon", ja: "\u6708", ko: "\uB2EC", zh: "\u6708\u4EAE" },
  Mercury: { en: "Mercury", ja: "\u6C34\u661F", ko: "\uC218\uC131", zh: "\u6C34\u661F" },
  Venus: { en: "Venus", ja: "\u91D1\u661F", ko: "\uAE08\uC131", zh: "\u91D1\u661F" },
  Mars: { en: "Mars", ja: "\u706B\u661F", ko: "\uD654\uC131", zh: "\u706B\u661F" },
  Jupiter: { en: "Jupiter", ja: "\u6728\u661F", ko: "\uBAA9\uC131", zh: "\u6728\u661F" },
  Saturn: { en: "Saturn", ja: "\u571F\u661F", ko: "\uD1A0\uC131", zh: "\u571F\u661F" },
  Uranus: { en: "Uranus", ja: "\u5929\u738B\u661F", ko: "\uCC9C\uC655\uC131", zh: "\u5929\u738B\u661F" },
  Neptune: { en: "Neptune", ja: "\u6D77\u738B\u661F", ko: "\uD574\uC655\uC131", zh: "\u6D77\u738B\u661F" },
  Pluto: { en: "Pluto", ja: "\u51A5\u738B\u661F", ko: "\uBA85\uC655\uC131", zh: "\u51A5\u738B\u661F" }
};
function normDeg(deg) {
  return (deg % 360 + 360) % 360;
}
function sunEclipticLon(date) {
  const time = Astronomy2.MakeTime(date);
  return normDeg(Astronomy2.SunPosition(time).elon);
}
function bodyEclipticLon(body, date) {
  const time = Astronomy2.MakeTime(date);
  if (body === Astronomy2.Body.Sun) return normDeg(Astronomy2.SunPosition(time).elon);
  const vec = Astronomy2.GeoVector(body, time, true);
  return normDeg(Astronomy2.Ecliptic(vec).elon);
}
function meanNorthNodeLon(date) {
  const jd = date.getTime() / 864e5 + 24405875e-1;
  const T = (jd - 2451545) / 36525;
  return normDeg(125.04452 - 1934.136261 * T + 20708e-7 * T * T);
}
function findDesignDate(birthUtc) {
  const birthSun = sunEclipticLon(birthUtc);
  const targetSun = normDeg(birthSun - 88);
  let low = birthUtc.getTime() - 95 * 864e5;
  let high = birthUtc.getTime() - 82 * 864e5;
  const angleDiff = (lon, target) => {
    let d = normDeg(lon - target);
    if (d > 180) d -= 360;
    return d;
  };
  for (let i = 0; i < 36; i++) {
    const mid = (low + high) / 2;
    const diff = angleDiff(sunEclipticLon(new Date(mid)), targetSun);
    if (diff > 0) {
      high = mid;
    } else {
      low = mid;
    }
  }
  return new Date((low + high) / 2);
}
function lonToGateLine(lon) {
  const shifted = normDeg(lon - 302);
  const gateIdx = Math.floor(shifted / 5.625) % 64;
  const rem = shifted - gateIdx * 5.625;
  const line = Math.min(6, Math.max(1, Math.floor(rem / 0.9375) + 1));
  return { gate: RAVE_GATES_ORDER[gateIdx], line };
}
function computeActivations(date, locale) {
  const sunLon = bodyEclipticLon(Astronomy2.Body.Sun, date);
  const earthLon = normDeg(sunLon + 180);
  const nnLon = meanNorthNodeLon(date);
  const snLon = normDeg(nnLon + 180);
  const specs = [
    { key: "Sun", lon: sunLon },
    { key: "Earth", lon: earthLon },
    { key: "North Node", lon: nnLon },
    { key: "South Node", lon: snLon },
    { key: "Moon", lon: bodyEclipticLon(Astronomy2.Body.Moon, date) },
    { key: "Mercury", lon: bodyEclipticLon(Astronomy2.Body.Mercury, date) },
    { key: "Venus", lon: bodyEclipticLon(Astronomy2.Body.Venus, date) },
    { key: "Mars", lon: bodyEclipticLon(Astronomy2.Body.Mars, date) },
    { key: "Jupiter", lon: bodyEclipticLon(Astronomy2.Body.Jupiter, date) },
    { key: "Saturn", lon: bodyEclipticLon(Astronomy2.Body.Saturn, date) },
    { key: "Uranus", lon: bodyEclipticLon(Astronomy2.Body.Uranus, date) },
    { key: "Neptune", lon: bodyEclipticLon(Astronomy2.Body.Neptune, date) },
    { key: "Pluto", lon: bodyEclipticLon(Astronomy2.Body.Pluto, date) }
  ];
  return specs.map((s) => {
    const gl = lonToGateLine(s.lon);
    return {
      body: s.key,
      bodyLabel: BODY_LABELS[s.key] ? pickL(locale, BODY_LABELS[s.key]) : s.key,
      gate: gl.gate,
      line: gl.line,
      longitude: Math.round(s.lon * 100) / 100
    };
  });
}
function isMotorConnectedToThroat(definedCenters, channels) {
  if (!definedCenters.has("throat")) return false;
  const motors = ["sacral", "solar_plexus", "heart", "root"];
  const adj = /* @__PURE__ */ new Map();
  for (const ch of channels) {
    const [u, v] = ch.centers;
    adj.set(u, [...adj.get(u) || [], v]);
    adj.set(v, [...adj.get(v) || [], u]);
  }
  const visited = /* @__PURE__ */ new Set(["throat"]);
  const queue = ["throat"];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const nxt of adj.get(cur) || []) {
      if (motors.includes(nxt)) return true;
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }
  return false;
}
function countConnectedComponents(definedCenters, channels) {
  if (definedCenters.size === 0) return 0;
  const adj = /* @__PURE__ */ new Map();
  for (const ch of channels) {
    const [u, v] = ch.centers;
    adj.set(u, [...adj.get(u) || [], v]);
    adj.set(v, [...adj.get(v) || [], u]);
  }
  const visited = /* @__PURE__ */ new Set();
  let comps = 0;
  for (const node of definedCenters) {
    if (visited.has(node)) continue;
    comps += 1;
    const q = [node];
    visited.add(node);
    while (q.length > 0) {
      const cur = q.shift();
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          q.push(nxt);
        }
      }
    }
  }
  return comps;
}
function calculateHumanDesignChart(input, locale = "zh-hant") {
  const utcMs = Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute) - input.utcOffsetHours * 36e5;
  const birthUtc = new Date(utcMs);
  const designUtc = findDesignDate(birthUtc);
  const personalityActivations = computeActivations(birthUtc, locale);
  const designActivations = computeActivations(designUtc, locale);
  const activeGates = /* @__PURE__ */ new Set([
    ...personalityActivations.map((a) => a.gate),
    ...designActivations.map((a) => a.gate)
  ]);
  const matchedChannels = CHANNELS.filter(
    (ch) => activeGates.has(ch.a) && activeGates.has(ch.b)
  ).map((ch) => ({
    id: `${ch.a}-${ch.b}`,
    gateA: ch.a,
    gateB: ch.b,
    name: pickL(locale, ch.name),
    centers: ch.centers,
    summary: pickL(locale, ch.desc)
  }));
  const definedSet = /* @__PURE__ */ new Set();
  for (const ch of matchedChannels) {
    definedSet.add(ch.centers[0]);
    definedSet.add(ch.centers[1]);
  }
  const allCenters = [
    "head",
    "ajna",
    "throat",
    "g",
    "heart",
    "spleen",
    "solar_plexus",
    "sacral",
    "root"
  ];
  const definedCenters = allCenters.filter((c) => definedSet.has(c));
  const undefinedCenters = allCenters.filter((c) => !definedSet.has(c));
  const hasSacral = definedSet.has("sacral");
  const motorToThroat = isMotorConnectedToThroat(definedSet, matchedChannels);
  let type;
  if (definedSet.size === 0) {
    type = "Reflector";
  } else if (hasSacral && motorToThroat) {
    type = "Manifesting Generator";
  } else if (hasSacral) {
    type = "Generator";
  } else if (motorToThroat) {
    type = "Manifestor";
  } else {
    type = "Projector";
  }
  const typeMeta = {
    Manifestor: {
      label: { en: "Manifestor", ja: "\u30DE\u30CB\u30D5\u30A7\u30B9\u30BF\u30FC", ko: "\uB9E4\uB2C8\uD398\uC2A4\uD130 (Manifestor)", zh: "\u986F\u793A\u8005 (Manifestor)" },
      strat: { en: "Inform before acting", ja: "\u884C\u52D5\u3059\u308B\u524D\u306B\u95A2\u4FC2\u8005\u3078\u77E5\u3089\u305B\u308B\uFF08\u30A4\u30F3\u30D5\u30A9\u30FC\u30E0\uFF09", ko: "\uD589\uB3D9\uD558\uAE30 \uC804\uC5D0 \uAD00\uACC4\uC790\uC5D0\uAC8C \uBBF8\uB9AC \uC54C\uB9AC\uAE30", zh: "\u884C\u52D5\u524D\u4E3B\u52D5\u544A\u77E5\u95DC\u9375\u76F8\u95DC\u4EBA" },
      sig: { en: "Peace", ja: "\u5E73\u548C", ko: "\uD3C9\uD654", zh: "\u5E73\u548C" },
      ns: { en: "Anger", ja: "\u6012\u308A", ko: "\uBD84\uB178", zh: "\u61A4\u6012" }
    },
    Generator: {
      label: { en: "Generator", ja: "\u30B8\u30A7\u30CD\u30EC\u30FC\u30BF\u30FC", ko: "\uC81C\uB108\uB808\uC774\uD130 (Generator)", zh: "\u751F\u7522\u8005 (Generator)" },
      strat: { en: "Wait to respond", ja: "\u5916\u304B\u3089\u306E\u304D\u3063\u304B\u3051\u306B\u4ED9\u9AA8\u3067\u5FDC\u7B54\u3059\u308B", ko: "\uAE30\uB2E4\uB838\uB2E4\uAC00 \uCC9C\uACE8 \uBC18\uC751\uC73C\uB85C \uC751\uB2F5\uD558\uAE30", zh: "\u7B49\u5F85\u56DE\u61C9\u5167\u5728\u771F\u5BE6\u52D5\u80FD" },
      sig: { en: "Satisfaction", ja: "\u6E80\u8DB3\u611F", ko: "\uB9CC\uC871\uAC10", zh: "\u6EFF\u8DB3\u611F" },
      ns: { en: "Frustration", ja: "\u30D5\u30E9\u30B9\u30C8\u30EC\u30FC\u30B7\u30E7\u30F3", ko: "\uC88C\uC808\uAC10", zh: "\u632B\u6557\u611F" }
    },
    "Manifesting Generator": {
      label: { en: "Manifesting Generator", ja: "\u30DE\u30CB\u30D5\u30A7\u30B9\u30C6\u30A3\u30F3\u30B0\u30FB\u30B8\u30A7\u30CD\u30EC\u30FC\u30BF\u30FC", ko: "\uB9E4\uB2C8\uD398\uC2A4\uD305 \uC81C\uB108\uB808\uC774\uD130 (MG)", zh: "\u986F\u793A\u751F\u7522\u8005 (Manifesting Generator)" },
      strat: { en: "Wait to respond, then inform", ja: "\u5FDC\u7B54\u3057\u3066\u304B\u3089\u95A2\u4FC2\u8005\u306B\u77E5\u3089\u305B\u3066\u7D20\u65E9\u304F\u52D5\u304F", ko: "\uBA3C\uC800 \uBC18\uC751\uD55C \uB4A4 \uC8FC\uBCC0\uC5D0 \uC54C\uB9AC\uACE0 \uBE60\uB974\uAC8C \uC2E4\uD589\uD558\uAE30", zh: "\u5148\u56DE\u61C9\u85A6\u9AA8\u52D5\u80FD\uFF0C\u518D\u5FEB\u901F\u544A\u77E5\u63A8\u9032" },
      sig: { en: "Satisfaction & Peace", ja: "\u6E80\u8DB3\u3068\u5E73\u548C", ko: "\uB9CC\uC871\uACFC \uD3C9\uD654", zh: "\u6EFF\u8DB3\u8207\u5E73\u548C" },
      ns: { en: "Frustration & Anger", ja: "\u30D5\u30E9\u30B9\u30C8\u30EC\u30FC\u30B7\u30E7\u30F3\u3068\u6012\u308A", ko: "\uC88C\uC808\uACFC \uBD84\uB178", zh: "\u632B\u6557\u8207\u61A4\u6012" }
    },
    Projector: {
      label: { en: "Projector", ja: "\u30D7\u30ED\u30B8\u30A7\u30AF\u30BF\u30FC", ko: "\uD504\uB85C\uC81D\uD130 (Projector)", zh: "\u6295\u5C04\u8005 (Projector)" },
      strat: { en: "Wait for genuine recognition & invitation", ja: "\u672C\u6765\u306E\u4FA1\u5024\u3092\u8A8D\u3081\u3089\u308C\u305F\u300C\u62DB\u5F85\u300D\u3092\u5F85\u3064", ko: "\uC9C4\uC815\uD55C \uC778\uC815\uACFC \uCD08\uB300\uB97C \uAE30\uB2E4\uB9AC\uAE30", zh: "\u7B49\u5F85\u771F\u6B63\u770B\u898B\u4F60\u50F9\u503C\u7684\u9080\u8ACB" },
      sig: { en: "Success", ja: "\u6210\u529F\u611F", ko: "\uC131\uACF5\uAC10", zh: "\u6210\u529F\u611F" },
      ns: { en: "Bitterness", ja: "\u82E6\u5473\uFF08\u5F92\u52B4\u611F\uFF09", ko: "\uC501\uC4F8\uD568", zh: "\u82E6\u6F80\u611F" }
    },
    Reflector: {
      label: { en: "Reflector", ja: "\u30EA\u30D5\u30EC\u30AF\u30BF\u30FC", ko: "\uB9AC\uD50C\uB809\uD130 (Reflector)", zh: "\u53CD\u6620\u8005 (Reflector)" },
      strat: { en: "Wait a full 28-day lunar cycle for major decisions", ja: "\u5927\u304D\u306A\u6C7A\u65AD\u306F28\u65E5\u9593\u306E\u6708\u306E\u30B5\u30A4\u30AF\u30EB\u3092\u7D4C\u3066\u6C7A\u3081\u308B", ko: "\uC911\uC694\uD55C \uACB0\uC815\uC740 28\uC77C \uB2EC\uC758 \uC8FC\uAE30\uB97C \uCDA9\uBD84\uD788 \uC9C0\uCF1C\uBCF8 \uB4A4 \uB0B4\uB9AC\uAE30", zh: "\u91CD\u5927\u6C7A\u5B9A\u7B49\u5F85\u5B8C\u6574 28 \u5929\u6708\u4EAE\u9031\u671F\u6821\u6E96" },
      sig: { en: "Surprise", ja: "\u9A5A\u304D", ko: "\uB180\uB77C\uC6C0", zh: "\u9A5A\u559C\u611F" },
      ns: { en: "Disappointment", ja: "\u5931\u671B", ko: "\uC2E4\uB9DD\uAC10", zh: "\u5931\u671B\u611F" }
    }
  };
  let authority;
  if (definedSet.has("solar_plexus")) {
    authority = pickL(locale, {
      en: "Emotional Authority (Ride the wave before deciding)",
      ja: "\u611F\u60C5\u6A29\u5A01\uFF08\u611F\u60C5\u306E\u6CE2\u304C\u843D\u3061\u7740\u304F\u306E\u3092\u5F85\u3063\u3066\u304B\u3089\u6C7A\u65AD\u3059\u308B\uFF09",
      ko: "\uAC10\uC815 \uAD8C\uC704 (\uAC10\uC815\uC758 \uD30C\uB3C4\uAC00 \uAC00\uB77C\uC549\uC744 \uB54C\uAE4C\uC9C0 \uAE30\uB2E4\uB9B0 \uB4A4 \uACB0\uC815\uD558\uAE30)",
      zh: "\u60C5\u7DD2\u6B0A\u5A01\uFF08\u91CD\u5927\u6C7A\u5B9A\u5FC5\u7B49\u60C5\u7DD2\u6CE2\u56DE\u843D\u518D\u62CD\u677F\uFF09"
    });
  } else if (definedSet.has("sacral")) {
    authority = pickL(locale, {
      en: "Sacral Authority (Trust immediate gut yes/no)",
      ja: "\u4ED9\u9AA8\u6A29\u5A01\uFF08\u304A\u8179\u306E\u5E95\u304B\u3089\u6E67\u304F\u5373\u6642\u306E\u30A4\u30A8\u30B9\uFF0F\u30CE\u30FC\u3092\u4FE1\u3058\u308B\uFF09",
      ko: "\uCC9C\uACE8 \uAD8C\uC704 (\uBAB8\uC774 \uC989\uAC01\uC801\uC73C\uB85C \uB290\uB07C\uB294 Yes/No \uBC18\uC751\uC744 \uC2E0\uB8B0\uD558\uAE30)",
      zh: "\u85A6\u9AA8\u6B0A\u5A01\uFF08\u76F8\u4FE1\u7B2C\u4E00\u79D2\u8EAB\u9AD4\u7684\u8208\u596E\u6216\u6392\u65A5\u53CD\u61C9\uFF09"
    });
  } else if (definedSet.has("spleen")) {
    authority = pickL(locale, {
      en: "Splenic Authority (Instant in-the-moment intuition)",
      ja: "\u813E\u81D3\u6A29\u5A01\uFF08\u305D\u306E\u77AC\u9593\u306B\u4E00\u5EA6\u3060\u3051\u8D70\u308B\u76F4\u611F\u30FB\u9055\u548C\u611F\u3092\u5927\u5207\u306B\u3059\u308B\uFF09",
      ko: "\uBE44\uC7A5 \uAD8C\uC704 (\uADF8 \uC21C\uAC04 \uD55C \uBC88\uB9CC \uC2A4\uCE58\uB294 \uC989\uAC01\uC801\uC778 \uC9C1\uAC10\uC744 \uB193\uCE58\uC9C0 \uC54A\uAE30)",
      zh: "\u76F4\u89BA\u6B0A\u5A01\uFF08\u7576\u4E0B\u7B2C\u4E00\u79D2\u7684\u76F4\u89BA\u8B66\u8A0A\u6700\u6E96\uFF0C\u4E0D\u53EF\u5FFD\u7565\uFF09"
    });
  } else if (definedSet.has("heart")) {
    authority = pickL(locale, {
      en: "Ego / Heart Authority (Commit only when you truly want it)",
      ja: "\u30A8\u30B4\u6A29\u5A01\uFF08\u5FC3\u304B\u3089\u671B\u307F\u3001\u7D0D\u5F97\u3067\u304D\u308B\u7D04\u675F\u3060\u3051\u3092\u5F15\u304D\u53D7\u3051\u308B\uFF09",
      ko: "\uC5D0\uACE0 \uAD8C\uC704 (\uB0B4\uAC00 \uC9C4\uC2EC\uC73C\uB85C \uC6D0\uD558\uACE0 \uBCF4\uC0C1\uC774 \uB9DE\uB294 \uC77C\uB9CC \uC57D\uC18D\uD558\uAE30)",
      zh: "\u610F\u5FD7\u529B\u6B0A\u5A01\uFF08\u53EA\u7B54\u61C9\u4F60\u771F\u5FC3\u60F3\u8D0F\u4E14\u6709\u56DE\u5831\u7684\u4E8B\uFF09"
    });
  } else if (definedSet.has("g")) {
    authority = pickL(locale, {
      en: "Self-Projected Authority (Hear your own truth aloud)",
      ja: "\u81EA\u5DF1\u6295\u5F71\u6A29\u5A01\uFF08\u4FE1\u983C\u3067\u304D\u308B\u4EBA\u306B\u58F0\u306B\u51FA\u3057\u3066\u8A71\u3057\u3001\u81EA\u5206\u306E\u672C\u97F3\u3092\u8074\u304F\uFF09",
      ko: "\uC790\uAE30\uD22C\uC601 \uAD8C\uC704 (\uBBFF\uB294 \uC0AC\uB78C \uC55E\uC5D0\uC11C \uC18C\uB9AC \uB0B4\uC5B4 \uB9D0\uD558\uBA70 \uB0B4 \uC9C4\uC2EC\uC744 \uB4E3\uAE30)",
      zh: "\u81EA\u6211\u6295\u5C04\u6B0A\u5A01\uFF08\u627E\u4FE1\u4EFB\u7684\u4EBA\u8AAA\u51FA\u53E3\uFF0C\u807D\u898B\u81EA\u5DF1\u7684\u771F\u5FC3\u7B54\u6848\uFF09"
    });
  } else if (definedSet.size === 0) {
    authority = pickL(locale, {
      en: "Lunar Authority (28-day clarity cycle)",
      ja: "\u6708\u306E\u6A29\u5A01\uFF0828\u65E5\u9593\u306E\u6708\u306E\u6E80\u3061\u6B20\u3051\u306E\u4E2D\u3067\u9759\u304B\u306B\u898B\u6975\u3081\u308B\uFF09",
      ko: "\uB2EC\uC758 \uAD8C\uC704 (28\uC77C \uB2EC\uC758 \uC8FC\uAE30\uB97C \uAC70\uCE58\uBA70 \uC120\uBA85\uB3C4\uB97C \uD655\uC778\uD558\uAE30)",
      zh: "\u6708\u4EAE\u9031\u671F\u6B0A\u5A01\uFF08\u91CD\u5927\u9078\u64C7\u7D93 28 \u5929\u89C0\u5BDF\u6700\u6E96\uFF09"
    });
  } else {
    authority = pickL(locale, {
      en: "Mental / Environmental Authority",
      ja: "\u74B0\u5883\uFF08\u30E1\u30F3\u30BF\u30EB\uFF09\u6A29\u5A01\uFF08\u5FC3\u5730\u3088\u3044\u7A7A\u9593\u3068\u5BFE\u8A71\u76F8\u624B\u3092\u9078\u3076\uFF09",
      ko: "\uD658\uACBD(\uBA58\uD0C8) \uAD8C\uC704 (\uD3B8\uC548\uD55C \uACF5\uAC04\uACFC \uC2E0\uB8B0\uD560 \uB300\uD654 \uC0C1\uB300 \uC18D\uC5D0\uC11C \uC815\uB9AC\uD558\uAE30)",
      zh: "\u74B0\u5883\uFF0F\u5916\u5728\u6B0A\u5A01\uFF08\u9078\u5C0D\u7A7A\u9593\u8207\u5C0D\u8A71\u5C0D\u8C61\u6700\u91CD\u8981\uFF09"
    });
  }
  const pSun = personalityActivations[0];
  const pEarth = personalityActivations[1];
  const dSun = designActivations[0];
  const dEarth = designActivations[1];
  const profile = `${pSun.line}/${dSun.line}`;
  const profMeta = PROFILE_NAMES[profile] || {
    en: `${profile} Profile`,
    ja: `${profile} \u30D7\u30ED\u30D5\u30A1\u30A4\u30EB`,
    ko: `${profile} \uD504\uB85C\uD30C\uC77C`,
    zh: `${profile} \u4EBA\u751F\u89D2\u8272`
  };
  const profileName = pickL(locale, profMeta);
  const comps = countConnectedComponents(definedSet, matchedChannels);
  const definition = comps === 0 ? pickL(locale, {
    en: "No Definition (Reflector)",
    ja: "\u7121\u5B9A\u7FA9\uFF08\u30EA\u30D5\u30EC\u30AF\u30BF\u30FC\uFF09",
    ko: "\uBB34\uC815\uC758 (\uB9AC\uD50C\uB809\uD130)",
    zh: "\u7121\u5B9A\u7FA9\uFF08\u53CD\u6620\u8005\uFF09"
  }) : comps === 1 ? pickL(locale, {
    en: "Single Definition",
    ja: "\u30B7\u30F3\u30B0\u30EB\u5B9A\u7FA9\uFF08\u81EA\u5DF1\u5B8C\u7D50\u578B\u30A8\u30CD\u30EB\u30AE\u30FC\uFF09",
    ko: "\uC2F1\uAE00 \uC815\uC758 (\uB3C5\uB9BD \uC644\uACB0\uD615 \uC5D0\uB108\uC9C0)",
    zh: "\u4E00\u5206\u4EBA\uFF08\u80FD\u91CF\u7368\u7ACB\u9589\u74B0\uFF09"
  }) : comps === 2 ? pickL(locale, {
    en: "Split Definition",
    ja: "\u30B9\u30D7\u30EA\u30C3\u30C8\u5B9A\u7FA9\uFF08\u4ED6\u8005\u3068\u306E\u88DC\u5B8C\u3067\u529B\u3092\u767A\u63EE\uFF09",
    ko: "\uC2A4\uD50C\uB9BF \uC815\uC758 (\uD611\uB825\uACFC \uBCF4\uC644\uC5D0\uC11C \uC2DC\uB108\uC9C0 \uBC1C\uD718)",
    zh: "\u4E8C\u5206\u4EBA\uFF08\u5929\u751F\u64C5\u9577\u900F\u904E\u5408\u4F5C\u4E92\u88DC\u80FD\u91CF\uFF09"
  }) : pickL(locale, {
    en: "Triple Split Definition",
    ja: "\u30C8\u30EA\u30D7\u30EB\u30B9\u30D7\u30EA\u30C3\u30C8\u5B9A\u7FA9\uFF08\u591A\u69D8\u306A\u5834\u3068\u306E\u63A5\u70B9\u3067\u6D3B\u6027\u5316\uFF09",
    ko: "\uD2B8\uB9AC\uD50C \uC2A4\uD50C\uB9BF \uC815\uC758 (\uB2E4\uC591\uD55C \uD658\uACBD\uACFC \uAD50\uB958\uD560 \uB54C \uD65C\uB825 \uC0C1\uC2B9)",
    zh: "\u4E09\u5206\u4EBA\uFF08\u8DE8\u5708\u5C64\u79FB\u52D5\u6700\u80FD\u6FC0\u767C\u9748\u611F\uFF09"
  });
  const incarnationCross = pickL(locale, {
    en: `Cross of Gates ${pSun.gate}/${pEarth.gate} | ${dSun.gate}/${dEarth.gate}`,
    ja: `\u30A4\u30F3\u30AB\u30FC\u30CD\u30FC\u30B7\u30E7\u30F3\u30AF\u30ED\u30B9\uFF1A\u610F\u8B58 ${pSun.gate}/${pEarth.gate} \xB7 \u7121\u610F\u8B58 ${dSun.gate}/${dEarth.gate}`,
    ko: `\uC778\uCE74\uB124\uC774\uC158 \uD06C\uB85C\uC2A4: \uC758\uC2DD ${pSun.gate}/${pEarth.gate} \xB7 \uBB34\uC758\uC2DD ${dSun.gate}/${dEarth.gate}`,
    zh: `\u8F2A\u8FF4\u4EA4\u53C9\uFF1A\u610F\u8B58 ${pSun.gate}\uFF0F${pEarth.gate} \xB7 \u6F5B\u610F\u8B58 ${dSun.gate}\uFF0F${dEarth.gate}`
  });
  const tm = typeMeta[type];
  const typeLabel = pickL(locale, tm.label);
  const strategy = pickL(locale, tm.strat);
  const signature = pickL(locale, tm.sig);
  const notSelfTheme = pickL(locale, tm.ns);
  const authShort = authority.split("\uFF08")[0].split(" (")[0];
  const defShort = definition.split("\uFF08")[0].split(" (")[0];
  const sep = locale === "en" ? ", " : locale === "ko" ? ", " : "\u30FB";
  const openLabels = undefinedCenters.slice(0, 3).map((c) => pickL(locale, CENTER_NAMES[c])).join(sep);
  const traitCards = [
    {
      eyebrow: `${typeLabel} \xB7 ${profile}`,
      headline: pickL(locale, {
        en: `Your decision OS: ${strategy}`,
        ja: `\u672C\u6765\u306E\u30B9\u30C8\u30E9\u30C6\u30B8\u30FC\uFF1A${strategy}`,
        ko: `\uB098\uC758 \uD575\uC2EC \uC804\uB7B5: ${strategy}`,
        zh: `\u4F60\u7684\u4EBA\u751F\u64CD\u4F5C\u7B56\u7565\uFF1A${strategy}`
      }),
      body: pickL(locale, {
        en: `When aligned, life feels like ${signature}. When you force things the wrong way, ${notSelfTheme} is your immediate red dashboard light.`,
        ja: `\u8A2D\u8A08\u3069\u304A\u308A\u306B\u52D5\u3051\u3066\u3044\u308B\u3068\u304D\u306F\u300C${signature}\u300D\u304C\u5E83\u304C\u308A\u3001\u7121\u7406\u3092\u91CD\u306D\u3066\u3044\u308B\u3068\u304D\u306F\u300C${notSelfTheme}\u300D\u304C\u505C\u6B62\u30B5\u30A4\u30F3\u3068\u3057\u3066\u73FE\u308C\u307E\u3059\u3002`,
        ko: `\uC124\uACC4\uB300\uB85C \uD750\uB97C \uB54C\uB294 '${signature}'\uC774(\uAC00) \uCC28\uC624\uB974\uACE0, \uC5B5\uC9C0\uB85C \uBC00\uC5B4\uBD99\uC77C \uB54C\uB294 '${notSelfTheme}' \uC2E0\uD638\uAC00 \uBE68\uAC04\uBD88\uCC98\uB7FC \uCF1C\uC838\uC694.`,
        zh: `\u8D70\u5C0D\u8ECC\u9053\u6642\u5167\u5FC3\u6E67\u73FE\u300C${signature}\u300D\uFF1B\u4E00\u65E6\u9055\u80CC\u8A2D\u8A08\u786C\u6490\uFF0C\u8EAB\u9AD4\u6703\u7ACB\u523B\u4EAE\u8D77\u300C${notSelfTheme}\u300D\u7D05\u71C8\u63D0\u9192\u4F60\u8E29\u715E\u8ECA\u3002`
      })
    },
    {
      eyebrow: pickL(locale, {
        en: `${definedCenters.length} Defined \xB7 ${undefinedCenters.length} Open Centers`,
        ja: `\u5B9A\u7FA9\u30BB\u30F3\u30BF\u30FC ${definedCenters.length} \xB7 \u672A\u5B9A\u7FA9\u30BB\u30F3\u30BF\u30FC ${undefinedCenters.length}`,
        ko: `\uC815\uC758 \uC13C\uD130 ${definedCenters.length}\uAC1C \xB7 \uC624\uD508 \uC13C\uD130 ${undefinedCenters.length}\uAC1C`,
        zh: `${definedCenters.length} \u500B\u6709\u8272\u5B9A\u7FA9\u4E2D\u5FC3 \xB7 ${undefinedCenters.length} \u500B\u7A7A\u767D\u4E2D\u5FC3`
      }),
      headline: pickL(locale, {
        en: `${matchedChannels.length} Active Channels power your repeatable edge`,
        ja: `${matchedChannels.length}\u672C\u306E\u6D3B\u6027\u30C1\u30E3\u30F3\u30CD\u30EB\u304C\u5B89\u5B9A\u3057\u305F\u5F37\u307F\u3092\u652F\u3048\u307E\u3059`,
        ko: `${matchedChannels.length}\uAC1C\uC758 \uD65C\uC131 \uCC44\uB110\uC774 \uAFB8\uC900\uD55C \uAC15\uC810\uC744 \uB9CC\uB4E4\uC5B4 \uC918\uC694`,
        zh: `\u5168\u5716\u5171 ${matchedChannels.length} \u689D\u901A\u9053\u5B9A\u7FA9\u4F60\u7684\u7A69\u5B9A\u5929\u8CE6`
      }),
      body: pickL(locale, {
        en: `Your defined centers stay reliable under pressure, while open centers (${openLabels || "none"}) absorb other people's urgency and emotions.`,
        ja: `\u5B9A\u7FA9\u30BB\u30F3\u30BF\u30FC\u306F\u5468\u56F2\u306B\u5DE6\u53F3\u3055\u308C\u306A\u3044\u518D\u73FE\u6027\u306E\u9AD8\u3044\u6301\u3061\u5473\u3067\u3059\u3002\u4E00\u65B9\u3001\u672A\u5B9A\u7FA9\u30BB\u30F3\u30BF\u30FC\uFF08${openLabels || "\u306A\u3057"}\uFF09\u306F\u4ED6\u4EBA\u306E\u7126\u308A\u3084\u611F\u60C5\u3092\u5438\u53CE\u3057\u3084\u3059\u3044\u9818\u57DF\u3067\u3059\u3002`,
        ko: `\uC815\uC758\uB41C \uC13C\uD130\uB294 \uBCC0\uD568\uC5C6\uC774 \uBC1C\uD718\uB418\uB294 \uB0B4 \uACE0\uC720 \uBB34\uAE30\uC774\uACE0, \uC624\uD508 \uC13C\uD130(${openLabels || "\uC5C6\uC74C"})\uB294 \uD0C0\uC778\uC758 \uC870\uAE09\uD568\uC774\uB098 \uAC10\uC815\uC744 \uC99D\uD3ED\uD574 \uBC1B\uC544\uB4E4\uC774\uAE30 \uC26C\uC6B4 \uC601\uC5ED\uC774\uC5D0\uC694.`,
        zh: `\u6709\u8272\u4E2D\u5FC3\u662F\u4F60\u4E0D\u9760\u5916\u754C\u5C31\u80FD\u7A69\u5B9A\u8F38\u51FA\u7684\u5E95\u724C\uFF1B\u7A7A\u767D\u4E2D\u5FC3\uFF08${openLabels || "\u5168\u5B9A\u7FA9"}\uFF09\u5247\u662F\u4F60\u6700\u5BB9\u6613\u66FF\u5225\u4EBA\u7126\u616E\u625B\u934B\u7684\u5236\u7D04\u5340\u3002`
      })
    },
    {
      eyebrow: incarnationCross,
      headline: pickL(locale, {
        en: `Life theme anchored in Sun Gate ${pSun.gate}.${pSun.line}`,
        ja: `\u30D7\u30ED\u30D5\u30A1\u30A4\u30EB\u300C${profileName.split("\uFF08")[0]}\u300D`,
        ko: `\uD504\uB85C\uD30C\uC77C '${profileName.split(" (")[0]}'`,
        zh: `\u4EBA\u751F\u89D2\u8272\u300C${profileName.split("\uFF08")[0]}\u300D`
      }),
      body: pickL(locale, {
        en: `${definition} \u2014 your outer personality (${pSun.line}-line) meets an unconscious body blueprint (${dSun.line}-line).`,
        ja: `${definition}\u3002\u5185\u7684\u6A29\u5A01\u3067\u3042\u308B\u300C${authShort}\u300D\u3092\u8EF8\u306B\u3059\u308B\u3053\u3068\u3067\u3001\u4ED5\u4E8B\u3082\u4EBA\u9593\u95A2\u4FC2\u3082\u6700\u5C0F\u306E\u529B\u3067\u6210\u679C\u304C\u51FA\u307E\u3059\u3002`,
        ko: `${definition} \uAD6C\uC870\uC5D0 '${authShort}'\uB97C \uACB0\uD569\uD574 \uD310\uB2E8\uD558\uBA74 \uC77C\uACFC \uAD00\uACC4 \uBAA8\uB450 \uBD88\uD544\uC694\uD55C \uC18C\uBAA8\uAC00 \uD06C\uAC8C \uC904\uC5B4\uB4E4\uC5B4\uC694.`,
        zh: `${definition}\u2014\u2014\u7D50\u5408\u5167\u5728\u300C${authShort}\u300D\uFF0C\u6C7A\u5B9A\u4E86\u4F60\u8CFA\u9322\u8207\u9078\u4F34\u4FB6\u6700\u7701\u529B\u7684\u8DEF\u5F91\u3002`
      })
    }
  ];
  const conditioningHook = pickL(locale, {
    en: `Detected ${undefinedCenters.length} Undefined Centers (${openLabels}) \u2014 this is where you unconsciously absorb others' urgency, underprice your work, or say yes out of guilt. Unlock full deconditioning protocol & channel monetization blueprint.`,
    ja: `${undefinedCenters.length}\u500B\u306E\u672A\u5B9A\u7FA9\u30BB\u30F3\u30BF\u30FC\uFF08${openLabels}\uFF09\u304C\u691C\u51FA\u3055\u308C\u307E\u3057\u305F\u3002\u4ED6\u4EBA\u306E\u7126\u308A\u3084\u671F\u5F85\u3092\u7121\u610F\u8B58\u306B\u80CC\u8CA0\u3044\u8FBC\u307F\u3084\u3059\u3044\u30DD\u30A4\u30F3\u30C8\u3068\u3001\u6761\u4EF6\u3065\u3051\u3092\u624B\u653E\u3059\u5B9F\u8DF5\u30AC\u30A4\u30C9\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
    ko: `\uCD1D ${undefinedCenters.length}\uAC1C\uC758 \uC624\uD508 \uC13C\uD130(${openLabels})\uAC00 \uD655\uC778\uB410\uC5B4\uC694. \uD0C0\uC778\uC758 \uC870\uAE09\uD568\uC774\uB098 \uAE30\uB300\uB97C \uBB34\uC758\uC2DD\uC911\uC5D0 \uB5A0\uC548\uAE30 \uC26C\uC6B4 \uD328\uD134\uACFC \uC870\uAC74\uD654 \uD574\uC18C\uBC95\uC744 \uC5F4\uC5B4 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
    zh: `\u5075\u6E2C\u5230\u4F60\u5171\u6709 ${undefinedCenters.length} \u500B\u7A7A\u767D\u80FD\u91CF\u4E2D\u5FC3\uFF08${openLabels}\uFF09\u2014\u2014\u9019\u6B63\u662F\u4F60\u5E38\u7121\u610F\u8B58\u5438\u6536\u5225\u4EBA\u7126\u616E\u3001\u66FF\u4EBA\u514D\u8CBB\u625B\u4E8B\u3001\u6216\u5728\u932F\u7684\u95DC\u4FC2\u88E1\u59D4\u5C48\u81EA\u5DF1\u7684\u300C\u975E\u81EA\u5DF1\u5236\u7D04\u6E90\u300D\uFF01\u89E3\u9396\u770B\u5B8C\u6574\u53BB\u5236\u7D04\u8655\u65B9\u8207\u901A\u9053\u8B8A\u73FE\u6307\u5357\u3002`
  });
  const conditioningUnlocked = pickL(locale, {
    en: `Your open ${openLabels} act like amplifiers: pause before saying yes when around rushed or stressed people. Anchor decisions strictly in ${authority} and monetize your defined channels (${matchedChannels.map((c) => c.name).join(", ") || "your top Solar gates"}).`,
    ja: `\u672A\u5B9A\u7FA9\u306E\u300C${openLabels}\u300D\u306F\u5468\u56F2\u306E\u30A8\u30CD\u30EB\u30AE\u30FC\u3092\u5897\u5E45\u3059\u308B\u6027\u8CEA\u304C\u3042\u308A\u307E\u3059\u3002\u7126\u3063\u3066\u3044\u308B\u4EBA\u306E\u305D\u3070\u3067\u5373\u7B54\u305B\u305A\u3001\u4E00\u4EBA\u306B\u306A\u3063\u3066\u300C${authority}\u300D\u3067\u78BA\u304B\u3081\u3066\u304B\u3089\u6C7A\u65AD\u3057\u307E\u3057\u3087\u3046\u3002\u5B9A\u7FA9\u30C1\u30E3\u30F3\u30CD\u30EB\uFF08${matchedChannels.map((c) => c.name).join("\u30FB") || `\u592A\u967D\u30B2\u30FC\u30C8${pSun.gate}`}\uFF09\u306B\u96C6\u4E2D\u3059\u308B\u306E\u304C\u6700\u3082\u52B9\u7387\u7684\u3067\u3059\u3002`,
    ko: `\uC5F4\uB824 \uC788\uB294 ${openLabels} \uC601\uC5ED\uC740 \uC8FC\uBCC0 \uC5D0\uB108\uC9C0\uB97C \uD06C\uAC8C \uC99D\uD3ED\uD574\uC694. \uC870\uAE09\uD55C \uC0AC\uB78C \uACC1\uC5D0\uC11C \uC989\uB2F5\uD558\uC9C0 \uB9D0\uACE0 \uD63C\uC790\uB9CC\uC758 \uACF5\uAC04\uC5D0\uC11C '${authority}'\uB85C \uD655\uC778\uD55C \uB4A4 \uACB0\uC815\uD574 \uBCF4\uC138\uC694. \uD65C\uC131 \uCC44\uB110(${matchedChannels.map((c) => c.name).join(", ") || `\uD0DC\uC591 \uAC8C\uC774\uD2B8 ${pSun.gate}`})\uC5D0 \uC9D1\uC911\uD560 \uB54C \uD6A8\uC728\uC774 \uAC00\uC7A5 \uB192\uC544\uC694.`,
    zh: `\u4F60\u7684\u7A7A\u767D\u300C${openLabels}\u300D\u50CF\u653E\u5927\u93E1\uFF1A\u5F85\u5728\u7126\u616E\u6216\u5F37\u52E2\u7684\u4EBA\u8EAB\u908A\u6642\uFF0C\u4F60\u5F88\u5BB9\u6613\u8AA4\u628A\u5C0D\u65B9\u7684\u6025\u8E81\u7576\u6210\u81EA\u5DF1\u7684\u7FA9\u52D9\u3002\u9047\u91CD\u5927\u9080\u7D04\u52D9\u5FC5\u96E2\u958B\u73FE\u5834\u51B7\u975C\uFF0C\u56B4\u5B88\u300C${authority}\u300D\uFF0C\u628A\u7CBE\u529B\u53EA\u6295\u56DE\u4F60\u6709\u8272\u901A\u9053\uFF08${matchedChannels.map((c) => c.name).join("\u3001") || `\u592A\u967D ${pSun.gate} \u9598\u9580`}\uFF09\u6700\u7701\u529B\u9AD8\u7522\u3002`
  });
  const firstChannelName = matchedChannels[0]?.name || pickL(locale, {
    en: `Gate ${pSun.gate}`,
    ja: `\u592A\u967D\u30B2\u30FC\u30C8${pSun.gate}`,
    ko: `\uD0DC\uC591 \uAC8C\uC774\uD2B8 ${pSun.gate}`,
    zh: `\u592A\u967D ${pSun.gate} \u9598\u9580`
  });
  const domainScores = [
    {
      id: "decisionFlow",
      label: pickL(locale, {
        en: "Decision Alignment",
        ja: "\u610F\u601D\u6C7A\u5B9A\u30FB\u30B9\u30C8\u30E9\u30C6\u30B8\u30FC\u9069\u5408\u5EA6",
        ko: "\uC758\uC0AC\uACB0\uC815 \uC815\uB82C\uB3C4",
        zh: "\u6C7A\u7B56\u9806\u6D41\u6307\u6578"
      }),
      freePreview: true,
      score: Math.min(91, 66 + matchedChannels.length * 4),
      tierLabel: pickL(locale, { en: "Strong Edge", ja: "\u5F37\u307F\u3042\u308A", ko: "\uAC15\uC810", zh: "\u6709\u512A\u52E2" }),
      curiosityHook: "",
      unlockedDetail: pickL(locale, {
        en: `Follow "${strategy}" paired with ${authority} to cut wasted detours by half.`,
        ja: `\u300C${strategy}\u300D\u3068\u300C${authShort}\u300D\u3092\u5FB9\u5E95\u3059\u308B\u3060\u3051\u3067\u3001\u9060\u56DE\u308A\u3084\u6D88\u8017\u3059\u308B\u6848\u4EF6\u306E\u5927\u534A\u3092\u672A\u7136\u306B\u9632\u3052\u307E\u3059\u3002`,
        ko: `'${strategy}' \uC804\uB7B5\uACFC '${authShort}' \uAE30\uC900\uC744 \uC9C0\uD0A4\uAE30\uB9CC \uD574\uB3C4 \uBD88\uD544\uC694\uD55C \uC2DC\uD589\uCC29\uC624\uC640 \uC18C\uBAA8\uC801\uC778 \uC77C\uC744 \uD06C\uAC8C \uC904\uC77C \uC218 \uC788\uC5B4\uC694.`,
        zh: `\u56B4\u683C\u843D\u5BE6\u300C${strategy}\u300D\u642D\u914D\u300C${authShort}\u300D\uFF0C\u80FD\u5E6B\u4F60\u76F4\u63A5\u907F\u958B\u516B\u6210\u4EE5\u4E0A\u932F\u8AA4\u5C08\u6848\u8207\u5167\u8017\u95DC\u4FC2\u3002`
      }),
      actionSteps: [
        pickL(locale, {
          en: `Use "${notSelfTheme}" as an instant stop-sign to audit commitments.`,
          ja: `\u300C${notSelfTheme}\u300D\u3092\u611F\u3058\u305F\u3089\u4E00\u5EA6\u7ACB\u3061\u6B62\u307E\u308A\u3001\u5F15\u304D\u53D7\u3051\u904E\u304E\u305F\u4E88\u5B9A\u3092\u898B\u76F4\u3057\u307E\u3057\u3087\u3046\u3002`,
          ko: `'${notSelfTheme}' \uAC10\uC815\uC774 \uC62C\uB77C\uC624\uBA74 \uC989\uC2DC \uBA48\uCDB0\uC11C \uBB34\uB9AC\uD558\uAC8C \uB5A0\uC548\uC740 \uC57D\uC18D\uC774 \uC5C6\uB294\uC9C0 \uC810\uAC80\uD574 \uBCF4\uC138\uC694.`,
          zh: `\u628A\u300C${notSelfTheme}\u300D\u7576\u6210\u5373\u6642\u8B66\u5831\uFF1A\u4E00\u65E6\u51FA\u73FE\u5C31\u505C\u4E0B\u4F86\u6AA2\u67E5\u662F\u4E0D\u662F\u7B54\u61C9\u4E86\u4E0D\u8A72\u625B\u7684\u4E8B\u3002`
        }),
        pickL(locale, {
          en: `Wait for clear ${authShort} confirmation on big bets.`,
          ja: `\u8EE2\u8077\u30FB\u72EC\u7ACB\u30FB\u7D50\u5A5A\u306A\u3069\u5927\u304D\u306A\u6C7A\u65AD\u307B\u3069\u300C${authShort}\u300D\u304C\u6574\u3046\u306E\u3092\u5F85\u3063\u3066\u9032\u3081\u307E\u3057\u3087\u3046\u3002`,
          ko: `\uC774\uC9C1\xB7\uB3D9\uC5C5\xB7\uACB0\uD63C\uCC98\uB7FC \uD070 \uACB0\uC815\uC77C\uC218\uB85D '${authShort}' \uD655\uC778\uC774 \uB05D\uB09C \uB4A4 \uD655\uC815\uD558\uC138\uC694.`,
          zh: `\u91CD\u5927\u8F49\u8077\u3001\u5408\u5925\u6216\u611F\u60C5\u627F\u8AFE\u524D\uFF0C\u56B4\u5B88\u300C${authShort}\u300D\u518D\u62CD\u677F\u3002`
        })
      ]
    },
    {
      id: "careerMonetization",
      label: pickL(locale, {
        en: "Career & Channel Monetization",
        ja: "\u4ED5\u4E8B\u30FB\u30C1\u30E3\u30F3\u30CD\u30EB\u53CE\u76CA\u5316\u9069\u6027",
        ko: "\uCEE4\uB9AC\uC5B4 \xB7 \uCC44\uB110 \uC218\uC775\uD654 \uC5ED\uB7C9",
        zh: "\u5929\u8CE6\u901A\u9053\u8B8A\u73FE\u529B"
      }),
      freePreview: false,
      score: Math.min(92, 64 + (definedSet.has("throat") ? 12 : 5) + (definedSet.has("heart") ? 10 : 4)),
      tierLabel: pickL(locale, { en: "High Leverage", ja: "\u9AD8\u30EC\u30D0\u30EC\u30C3\u30B8", ko: "\uB192\uC740 \uB808\uBC84\uB9AC\uC9C0", zh: "\u9AD8\u69D3\u687F" }),
      curiosityHook: pickL(locale, {
        en: `${typeLabel} with ${profile} profile \u2014 should you build solo, lead teams, or charge high-ticket advisory? Unlock your exact monetization structure.`,
        ja: `${typeLabel} \xD7 \u30D7\u30ED\u30D5\u30A1\u30A4\u30EB${profile}\u306E\u7D44\u307F\u5408\u308F\u305B\u306F\u3001\u72EC\u7ACB\u30FB\u5C02\u9580\u9867\u554F\u30FB\u30C1\u30FC\u30E0\u7D71\u62EC\u306E\u3069\u308C\u3067\u6700\u3082\u53CE\u76CA\u304C\u4F38\u3073\u308B\u3067\u3057\u3087\u3046\u304B\uFF1F\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `${typeLabel} \xD7 ${profile} \uD504\uB85C\uD30C\uC77C \uC870\uD569\uC740 1\uC778 \uC0AC\uC5C5, \uC804\uBB38 \uC790\uBB38, \uD300 \uB9AC\uB354 \uC911 \uC5B4\uB514\uC11C \uC218\uC775\uC774 \uAC00\uC7A5 \uC798 \uB0A0\uAE4C\uC694? \uC7A0\uAE08\uC744 \uC5F4\uC5B4 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `${typeLabel}\u642D\u914D\u300C${profile}\u300D\u89D2\u8272\u2014\u2014\u4F60\u7A76\u7ADF\u9069\u5408\u7368\u7ACB\u5275\u696D\u3001\u9AD8\u5BA2\u55AE\u9867\u554F\u9084\u662F\u5E36\u5718\u968A\u638C\u6B0A\uFF1F\u89E3\u9396\u770B\u901A\u9053\u8B8A\u73FE\u5F97\u5206\u8207\u5B9A\u50F9\u7B56\u7565`
      }),
      unlockedDetail: pickL(locale, {
        en: `As a ${typeLabel} (${profile}), your highest income flows when your work matches your defined channels rather than mimicking hustle scripts.`,
        ja: `${typeLabel}\uFF08${profile}\uFF09\u306F\u4ED6\u4EBA\u306E\u50CD\u304D\u65B9\u3092\u771F\u4F3C\u308B\u3088\u308A\u3001\u81EA\u5206\u306E\u5B9A\u7FA9\u30C1\u30E3\u30F3\u30CD\u30EB\u306B\u6CBF\u3063\u305F\u5F79\u5272\u8A2D\u8A08\u3067\u6700\u3082\u9AD8\u3044\u5831\u916C\u3092\u5F97\u3089\u308C\u307E\u3059\u3002`,
        ko: `${typeLabel}(${profile}) \uD0C0\uC785\uC740 \uB0A8\uC758 \uC131\uACF5 \uBC29\uC2DD\uC744 \uC5B5\uC9C0\uB85C \uB530\uB77C \uD558\uAE30\uBCF4\uB2E4 \uB0B4 \uD65C\uC131 \uCC44\uB110\uC5D0 \uB9DE\uCD98 \uD3EC\uC9C0\uC158\uC5D0\uC11C \uAC00\uC7A5 \uB192\uC740 \uC131\uACFC\uB97C \uB0B4\uC694.`,
        zh: `\u8EAB\u70BA\u300C${typeLabel}\uFF08${profile}\uFF09\u300D\uFF0C\u4F60\u7684\u8CA1\u5BCC\u5929\u82B1\u677F\u4F86\u81EA\u9806\u8457\u6709\u8272\u901A\u9053\u904B\u4F5C\uFF0C\u7D55\u4E0D\u80FD\u7167\u642C\u5225\u4EBA\u985E\u578B\u7684\u786C\u62FC\u5287\u672C\u3002`
      }),
      actionSteps: [
        pickL(locale, {
          en: `Position offers around your ${firstChannelName} gift rather than raw hours.`,
          ja: `\u52B4\u50CD\u6642\u9593\u3067\u306F\u306A\u304F\u300C${firstChannelName}\u300D\u306E\u6210\u679C\u4FA1\u5024\u3067\u5358\u4FA1\u3092\u8A2D\u5B9A\u3057\u307E\u3057\u3087\u3046\u3002`,
          ko: `\uB2E8\uC21C \uC2DC\uAC04 \uD310\uB9E4\uBCF4\uB2E4 '${firstChannelName}'\uC758 \uAC15\uC810\uC774 \uB4DC\uB7EC\uB098\uB294 \uACB0\uACFC\uBB3C \uC911\uC2EC\uC73C\uB85C \uB2E8\uAC00\uB97C \uC124\uACC4\uD558\uC138\uC694.`,
          zh: `\u628A\u5831\u50F9\u7D50\u69CB\u5C0D\u6E96\u300C${firstChannelName}\u300D\u6210\u679C\u4EA4\u4ED8\uFF0C\u800C\u975E\u55AE\u7D14\u8CE3\u5DE5\u6642\u3002`
        }),
        pickL(locale, {
          en: "Drop tasks that drain your open centers without real leverage.",
          ja: "\u672A\u5B9A\u7FA9\u30BB\u30F3\u30BF\u30FC\u3092\u6D88\u8017\u3055\u305B\u308B\u3060\u3051\u306E\u4F5C\u696D\u306F\u65E9\u3081\u306B\u624B\u653E\u3059\u306E\u304C\u5F97\u7B56\u3067\u3059\u3002",
          ko: "\uC624\uD508 \uC13C\uD130\uB9CC \uC18C\uBAA8\uC2DC\uD0A4\uB294 \uBC18\uBCF5 \uC7A1\uBB34\uB294 \uACFC\uAC10\uD788 \uC904\uC774\uAC70\uB098 \uC704\uC784\uD574 \uBCF4\uC138\uC694.",
          zh: "\u9060\u96E2\u8B93\u4F60\u9577\u671F\u611F\u5230\u7CBE\u75B2\u529B\u7AED\u7684\u7A7A\u767D\u4E2D\u5FC3\u6D88\u8017\u578B\u4EFB\u52D9\u3002"
        })
      ]
    },
    {
      id: "loveChemistry",
      label: pickL(locale, {
        en: "Aura & Relational Chemistry",
        ja: "\u30AA\u30FC\u30E9\u76F8\u6027\u30FB\u30D1\u30FC\u30C8\u30CA\u30FC\u30B7\u30C3\u30D7\u50BE\u5411",
        ko: "\uC624\uB77C \uAD81\uD569 \xB7 \uAD00\uACC4 \uD328\uD134",
        zh: "\u6C23\u5834\u5F15\u529B\u8207\u95DC\u4FC2\u6A21\u5F0F"
      }),
      freePreview: false,
      score: Math.min(90, 62 + (comps === 2 ? 14 : 8) + (definedSet.has("solar_plexus") ? 6 : 9)),
      tierLabel: pickL(locale, { en: "Clear Signal", ja: "\u660E\u78BA\u306A\u50BE\u5411", ko: "\uB69C\uB837\uD55C \uC2E0\uD638", zh: "\u8A0A\u865F\u9BAE\u660E" }),
      curiosityHook: pickL(locale, {
        en: `${defShort} creates a very specific magnetic pull toward partners who bridge your split \u2014 unlock which aura type heals vs. drains you.`,
        ja: `\u300C${defShort}\u300D\u306F\u7279\u5B9A\u306E\u88DC\u5B8C\u76F8\u624B\u3078\u5F37\u304F\u60F9\u304B\u308C\u308B\u69CB\u9020\u3092\u6301\u3061\u307E\u3059\u3002\u5FC3\u5730\u3088\u3044\u76F8\u624B\u3068\u6D88\u8017\u3059\u308B\u76F8\u624B\u306E\u898B\u5206\u3051\u65B9\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `'${defShort}' \uAD6C\uC870\uB294 \uD2B9\uC815 \uBCF4\uC644 \uC0C1\uB300\uB97C \uAC15\uD558\uAC8C \uB04C\uC5B4\uB2F9\uACA8\uC694. \uB098\uB97C \uCC44\uC6CC \uC8FC\uB294 \uC778\uC5F0\uACFC \uC9C0\uCE58\uAC8C \uD558\uB294 \uC778\uC5F0\uC758 \uCC28\uC774\uB97C \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `\u4F60\u7684\u300C${defShort}\u300D\u6C7A\u5B9A\u4E86\u4F60\u5929\u751F\u6703\u88AB\u54EA\u7A2E\u80FD\u91CF\u4E92\u88DC\u5C0D\u8C61\u5F37\u70C8\u5438\u5F15\u2014\u2014\u70BA\u4F55\u6709\u4E9B\u95DC\u4FC2\u4E00\u9760\u8FD1\u5C31\u4E0A\u766E\u537B\u8D8A\u8655\u8D8A\u7D2F\uFF1F\u89E3\u9396\u770B\u95DC\u4FC2\u8655\u65B9`
      }),
      unlockedDetail: pickL(locale, {
        en: "Respect each other's aura boundaries and sleeping space if you have an open Sacral or Solar Plexus.",
        ja: "\u4ED9\u9AA8\u3084\u592A\u967D\u795E\u7D4C\u53E2\u304C\u672A\u5B9A\u7FA9\u306E\u5834\u5408\u3001\u76F8\u624B\u306E\u30A8\u30CD\u30EB\u30AE\u30FC\u3092\u81EA\u5206\u306E\u3082\u306E\u3068\u601D\u3044\u8FBC\u307F\u3084\u3059\u3044\u306E\u3067\u3001\u4E00\u4EBA\u306E\u56DE\u5FA9\u6642\u9593\u3092\u5171\u6709\u30EB\u30FC\u30EB\u306B\u3059\u308B\u3068\u95A2\u4FC2\u304C\u5B89\u5B9A\u3057\u307E\u3059\u3002",
        ko: "\uCC9C\uACE8\uC774\uB098 \uAC10\uC815 \uC13C\uD130\uAC00 \uC5F4\uB824 \uC788\uB2E4\uBA74 \uC0C1\uB300\uC758 \uAC10\uC815\uC744 \uB0B4 \uAC83\uCC98\uB7FC \uB5A0\uC548\uAE30 \uC26C\uC6CC\uC694. \uD63C\uC790 \uCDA9\uC804\uD558\uB294 \uC2DC\uAC04\uC744 \uC11C\uB85C \uC874\uC911\uD558\uBA74 \uAD00\uACC4\uAC00 \uD6E8\uC52C \uD3B8\uC548\uD574\uC838\uC694.",
        zh: "\u770B\u61C2\u5169\u4EBA\u80FD\u91CF\u4E2D\u5FC3\u7684\u300C\u63A5\u901A vs \u96FB\u78C1\u5438\u5F15\u300D\uFF0C\u5C31\u80FD\u5206\u6E05\u9019\u500B\u4EBA\u662F\u5E6B\u4F60\u88DC\u6C23\u7684\u6B63\u7DE3\uFF0C\u9084\u662F\u55AE\u7D14\u653E\u5927\u4F60\u7126\u616E\u7684\u6D88\u8017\u578B\u95DC\u4FC2\u3002"
      }),
      actionSteps: [
        pickL(locale, {
          en: "Never absorb a partner's emotional wave as your own emergency.",
          ja: "\u76F8\u624B\u306E\u611F\u60C5\u306E\u6CE2\u3092\u81EA\u5206\u306E\u8CAC\u4EFB\u3068\u3057\u3066\u62B1\u3048\u8FBC\u307E\u305A\u3001\u5C11\u3057\u7A7A\u9593\u3092\u7A7A\u3051\u3066\u5BFE\u8A71\u3057\u307E\u3057\u3087\u3046\u3002",
          ko: "\uC0C1\uB300\uC758 \uAC10\uC815 \uAE30\uBCF5\uC744 \uB0B4 \uCC45\uC784\uC73C\uB85C \uB5A0\uC548\uC9C0 \uB9D0\uACE0 \uC7A0\uC2DC \uAC70\uB9AC\uB97C \uB454 \uB4A4 \uCC28\uBD84\uD788 \uB300\uD654\uD558\uC138\uC694.",
          zh: "\u82E5\u60C5\u7DD2\u4E2D\u5FC3\u7A7A\u767D\uFF0C\u8A18\u5F97\u300C\u5C0D\u65B9\u7684\u58DE\u60C5\u7DD2\u4E0D\u662F\u4F60\u7684\u8CAC\u4EFB\u300D\uFF0C\u5148\u62BD\u96E2\u7A7A\u9593\u518D\u6E9D\u901A\u3002"
        }),
        pickL(locale, {
          en: "Agree on solo recharge rituals\u2014especially for open centers.",
          ja: "\u304A\u4E92\u3044\u306B\u4E00\u4EBA\u306E\u4F11\u606F\u6642\u9593\u3092\u5C0A\u91CD\u3059\u308B\u7FD2\u6163\u304C\u3001\u9577\u671F\u7684\u306A\u5FC3\u5730\u3088\u3055\u3092\u5B88\u308A\u307E\u3059\u3002",
          ko: "\uAC01\uC790 \uD63C\uC790 \uD68C\uBCF5\uD560 \uC218 \uC788\uB294 \uBB3C\uB9AC\uC801 \uC5EC\uC720 \uC2DC\uAC04\uC744 \uD569\uC758\uD574 \uB450\uBA74 \uCE5C\uBC00\uAC10\uC774 \uB354 \uC624\uB798\uAC00\uC694.",
          zh: "\u7D66\u5F7C\u6B64\u4FDD\u7559\u7368\u7ACB\u5145\u96FB\u7684\u7269\u7406\u7A7A\u9593\uFF0C\u95DC\u4FC2\u4FDD\u9BAE\u5EA6\u7FFB\u500D\u3002"
        })
      ]
    },
    {
      id: "burnoutShield",
      label: pickL(locale, {
        en: "Deconditioning & Burnout Shield",
        ja: "\u6761\u4EF6\u3065\u3051\u89E3\u9664\u30FB\u75B2\u52B4\u9632\u885B\u529B",
        ko: "\uC870\uAC74\uD654 \uD574\uC18C \xB7 \uBC88\uC544\uC6C3 \uBC29\uC5B4\uB825",
        zh: "\u6297\u5167\u8017\u8207\u53BB\u5236\u7D04\u9632\u79A6"
      }),
      freePreview: false,
      score: Math.max(52, 84 - undefinedCenters.length * 3),
      tierLabel: undefinedCenters.length >= 5 ? pickL(locale, { en: "Needs Strategy", ja: "\u30B1\u30A2\u91CD\u8996", ko: "\uBCF4\uD638 \uD544\uC694", zh: "\u9700\u4FDD\u8B77" }) : pickL(locale, { en: "Solid", ja: "\u5B89\u5B9A", ko: "\uC548\uC815", zh: "\u7A69\u5065" }),
      curiosityHook: pickL(locale, {
        en: `${undefinedCenters.length} open centers make you unusually perceptive\u2014and vulnerable to burnout when boundaries blur. Unlock your exact shield.`,
        ja: `${undefinedCenters.length}\u500B\u306E\u672A\u5B9A\u7FA9\u30BB\u30F3\u30BF\u30FC\u306F\u512A\u308C\u305F\u5171\u611F\u529B\u3092\u3082\u305F\u3089\u3059\u4E00\u65B9\u3001\u5883\u754C\u304C\u66D6\u6627\u306B\u306A\u308B\u3068\u75B2\u308C\u3084\u3059\u3044\u5F31\u70B9\u306B\u3082\u306A\u308A\u307E\u3059\u3002\u56DE\u5FA9\u30D7\u30ED\u30C8\u30B3\u30EB\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `${undefinedCenters.length}\uAC1C\uC758 \uC624\uD508 \uC13C\uD130\uB294 \uB6F0\uC5B4\uB09C \uACF5\uAC10\uB825\uC744 \uC8FC\uC9C0\uB9CC \uACBD\uACC4\uAC00 \uD750\uB824\uC9C0\uBA74 \uBC88\uC544\uC6C3\uC774 \uC624\uAE30 \uC26C\uC6CC\uC694. \uB9DE\uCDA4 \uD68C\uBCF5\uBC95\uC744 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `\u5168\u5716 ${undefinedCenters.length} \u500B\u7A7A\u767D\u4E2D\u5FC3\u8B93\u4F60\u64C1\u6709\u8D85\u5F37\u5171\u60C5\u6D1E\u5BDF\u529B\uFF0C\u537B\u4E5F\u6700\u5BB9\u6613\u300C\u66FF\u5225\u4EBA\u5FD9\u5230\u81EA\u5DF1\u900F\u652F\u300D\u2014\u2014\u89E3\u9396\u770B\u5C08\u5C6C\u56DE\u8840\u6E05\u55AE`
      }),
      unlockedDetail: conditioningUnlocked,
      actionSteps: [
        pickL(locale, {
          en: "Sleep or decompress solo for 20+ minutes nightly to discharge absorbed aura.",
          ja: "\u5C31\u5BDD\u524D\u306B20\u5206\u307B\u3069\u4E00\u4EBA\u306E\u9759\u304B\u306A\u6642\u9593\u3092\u6301\u3061\u3001\u65E5\u4E2D\u306B\u5438\u53CE\u3057\u305F\u4ED6\u4EBA\u306E\u6C17\u914D\u3092\u30EA\u30BB\u30C3\u30C8\u3057\u307E\u3057\u3087\u3046\u3002",
          ko: "\uC7A0\uB4E4\uAE30 \uC804 20\uBD84 \uC774\uC0C1 \uC628\uC804\uD788 \uD63C\uC790 \uC26C\uBA70 \uD558\uB8E8 \uB3D9\uC548 \uD761\uC218\uD55C \uC678\uBD80 \uC5D0\uB108\uC9C0\uB97C \uBE44\uC6CC \uB0B4\uC138\uC694.",
          zh: "\u6BCF\u5929\u7761\u524D\u4FDD\u7559 20 \u5206\u9418\u5B8C\u5168\u7368\u8655\uFF0C\u628A\u4E00\u6574\u5929\u5F9E\u7A7A\u767D\u4E2D\u5FC3\u5438\u9032\u4F86\u7684\u96DC\u8A0A\u6392\u7A7A\u3002"
        }),
        pickL(locale, {
          en: "Drop commitments accepted purely to prove your worth.",
          ja: "\u300C\u81EA\u5206\u306E\u4FA1\u5024\u3092\u8A3C\u660E\u3059\u308B\u305F\u3081\u3060\u3051\u300D\u306B\u5F15\u304D\u53D7\u3051\u305F\u4E88\u5B9A\u3092\u4E00\u3064\u624B\u653E\u3057\u3066\u307F\u3066\u304F\u3060\u3055\u3044\u3002",
          ko: "\uB0B4 \uAC00\uCE58\uB97C \uC99D\uBA85\uD558\uAE30 \uC704\uD574 \uC5B5\uC9C0\uB85C \uB9E1\uC740 \uC77C\uC815 \uD55C \uAC00\uC9C0\uB97C \uC9C0\uAE08 \uBC14\uB85C \uC815\uB9AC\uD574 \uBCF4\uC138\uC694.",
          zh: "\u7ACB\u523B\u780D\u6389\u4E00\u4EF6\u300C\u53EA\u662F\u70BA\u4E86\u8B49\u660E\u81EA\u5DF1\u5F88\u6709\u50F9\u503C\u300D\u624D\u52C9\u5F37\u7B54\u61C9\u7684\u96DC\u4E8B\u3002"
        })
      ]
    },
    {
      id: "incarnationMission",
      label: pickL(locale, {
        en: "Incarnation Cross Life Purpose",
        ja: "\u30A4\u30F3\u30AB\u30FC\u30CD\u30FC\u30B7\u30E7\u30F3\u30AF\u30ED\u30B9\uFF08\u4EBA\u751F\u30C6\u30FC\u30DE\uFF09",
        ko: "\uC778\uCE74\uB124\uC774\uC158 \uD06C\uB85C\uC2A4 (\uC778\uC0DD \uC0AC\uBA85)",
        zh: "\u8F2A\u8FF4\u4EA4\u53C9\u4EBA\u751F\u4F7F\u547D"
      }),
      freePreview: false,
      score: 79,
      tierLabel: pickL(locale, { en: "Signature Path", ja: "\u4E2D\u6838\u30C6\u30FC\u30DE", ko: "\uD575\uC2EC \uACBD\uB85C", zh: "\u6838\u5FC3\u5929\u547D" }),
      curiosityHook: pickL(locale, {
        en: `${incarnationCross} \u2014 70% of your life blueprint flows through these 4 Sun/Earth gates. Unlock how your mission unfolds after 30.`,
        ja: `${incarnationCross}\u306F\u30C1\u30E3\u30FC\u30C8\u5168\u4F53\u306E\u7D047\u5272\u3092\u8C61\u5FB4\u3059\u308B\u4E2D\u6838\u8EF8\u3067\u3059\u300230\u4EE3\u4EE5\u964D\u306B\u672C\u9818\u304C\u958B\u82B1\u3059\u308B\u821E\u53F0\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `${incarnationCross}\uB294 \uC804\uCCB4 \uC124\uACC4\uC758 70%\uB97C \uCC28\uC9C0\uD558\uB294 \uD575\uC2EC \uCD95\uC774\uC5D0\uC694. 30\uB300 \uC774\uD6C4 \uBCF8\uACA9\uC801\uC73C\uB85C \uD3BC\uCCD0\uC9C0\uB294 \uBB34\uB300\uB97C \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `\u4F60\u7684\u300C${incarnationCross}\u300D\u4F54\u4E86\u5168\u5716 70% \u4EBA\u751F\u4E3B\u8EF8\u80FD\u91CF\u2014\u2014\u4E09\u5341\u6B72\u5F8C\u4F60\u771F\u6B63\u8A72\u7AD9\u4E0A\u7684\u821E\u53F0\u662F\u4EC0\u9EBC\uFF1F\u89E3\u9396\u5C55\u958B\u5B8C\u6574\u89E3\u6790`
      }),
      unlockedDetail: pickL(locale, {
        en: `Anchored by Personality Sun Gate ${pSun.gate}.${pSun.line} and Earth Gate ${pEarth.gate}.${pEarth.line}, your purpose blooms organically once Strategy & Authority come first.`,
        ja: `\u30D1\u30FC\u30BD\u30CA\u30EA\u30C6\u30A3\u592A\u967D\u30B2\u30FC\u30C8${pSun.gate}.${pSun.line}\u3068\u5730\u7403\u30B2\u30FC\u30C8${pEarth.gate}.${pEarth.line}\u304C\u8EF8\u3068\u306A\u308A\u307E\u3059\u3002\u30B9\u30C8\u30E9\u30C6\u30B8\u30FC\u3068\u5185\u7684\u6A29\u5A01\u3092\u512A\u5148\u3059\u308B\u307B\u3069\u3001\u5F79\u5272\u306F\u81EA\u7136\u3068\u5F62\u306B\u306A\u308A\u307E\u3059\u3002`,
        ko: `\uD37C\uC2A4\uB110\uB9AC\uD2F0 \uD0DC\uC591 \uAC8C\uC774\uD2B8 ${pSun.gate}.${pSun.line}\uACFC \uC9C0\uAD6C \uAC8C\uC774\uD2B8 ${pEarth.gate}.${pEarth.line}\uC744 \uCD95\uC73C\uB85C, \uC804\uB7B5\uACFC \uB0B4\uC801 \uAD8C\uC704\uB97C \uC6B0\uC120\uD560 \uB54C \uC0AC\uBA85\uC774 \uC790\uC5F0\uC2A4\uB7FD\uAC8C \uC5F4\uB824\uC694.`,
        zh: `\u4EE5\u610F\u8B58\u592A\u967D ${pSun.gate}.${pSun.line} \u8207\u5730\u7403 ${pEarth.gate}.${pEarth.line} \u70BA\u8EF8\uFF0C\u7576\u4F60\u4E0D\u518D\u9006\u8457\u8A2D\u8A08\u786C\u625B\uFF0C\u4EBA\u751F\u4F7F\u547D\u8207\u9AD8\u56DE\u5831\u821E\u53F0\u6703\u81EA\u7136\u6D6E\u73FE\u3002`
      }),
      actionSteps: [
        pickL(locale, {
          en: "Review quarterly whether your main project sparks Signature or Not-Self.",
          ja: "\u56DB\u534A\u671F\u3054\u3068\u306B\u4E3B\u529B\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u304C\u300C\u30B7\u30B0\u30CD\u30C1\u30E3\u30FC\u300D\u304B\u300C\u975E\u81EA\u5DF1\u300D\u304B\u68DA\u5378\u3057\u3057\u307E\u3057\u3087\u3046\u3002",
          ko: "\uBD84\uAE30\uB9C8\uB2E4 \uB0B4\uAC00 \uAC00\uC7A5 \uACF5\uB4E4\uC774\uB294 \uC77C\uC774 \uC2DC\uADF8\uB2C8\uCC98\uC640 \uBE44\uC790\uC544 \uC911 \uC5B4\uB290 \uCABD\uC744 \uBD88\uB7EC\uC624\uB294\uC9C0 \uC810\uAC80\uD558\uC138\uC694.",
          zh: "\u6BCF\u5B63\u76E4\u9EDE\u4E00\u6B21\u76EE\u524D\u6295\u5165\u6700\u591A\u7684\u4E8B\uFF0C\u5E36\u7D66\u4F60\u7684\u662F\u300C\u6EFF\u8DB3\uFF0F\u6210\u529F\u300D\u9084\u662F\u300C\u632B\u6557\uFF0F\u82E6\u6F80\u300D\u3002"
        }),
        pickL(locale, {
          en: "Build your signature body of work around your conscious Sun gate.",
          ja: "\u610F\u8B58\u306E\u592A\u967D\u30B2\u30FC\u30C8\u304C\u793A\u3059\u6301\u3061\u5473\u3092\u8EF8\u306B\u4EE3\u8868\u4F5C\u3092\u80B2\u3066\u308B\u3068\u3001\u9577\u671F\u7684\u306A\u8907\u5229\u304C\u52B9\u304D\u307E\u3059\u3002",
          ko: "\uC758\uC2DD \uD0DC\uC591 \uAC8C\uC774\uD2B8\uAC00 \uAC00\uB9AC\uD0A4\uB294 \uACE0\uC720 \uD14C\uB9C8\uC5D0 \uB300\uD45C \uC791\uC5C5\uC744 \uC9D1\uC911\uD560\uC218\uB85D \uBCF5\uB9AC \uD6A8\uACFC\uAC00 \uCEE4\uC838\uC694.",
          zh: "\u628A\u500B\u4EBA\u4EE3\u8868\u4F5C\u5C0D\u6E96\u6838\u5FC3\u592A\u967D\u9598\u9580\u5929\u8CE6\uFF0C\u8907\u5229\u901F\u5EA6\u6700\u5FEB\u3002"
        })
      ]
    }
  ];
  return {
    engineVersion: "solis-hd-1.0.0 (astronomy-engine 88\xB0 solar design + 64 Rave Gates)",
    designUtcIso: designUtc.toISOString(),
    type,
    typeLabel,
    strategy,
    signature,
    notSelfTheme,
    authority,
    profile,
    profileName,
    definition,
    incarnationCross,
    definedCenters,
    undefinedCenters,
    channels: matchedChannels,
    personalityActivations,
    designActivations,
    traitCards,
    conditioningHook,
    conditioningUnlocked,
    domainScores
  };
}

// ../../src/lib/engines/vedic.ts
import * as Astronomy3 from "astronomy-engine";
var RASHIS = [
  { en: "Aries", sanskrit: "Mesha", label: { en: "Aries (Mesha)", ja: "\u7261\u7F8A\u5EA7 (\u30E1\u30FC\u30B7\u30E3)", ko: "\uC591\uC790\uB9AC (\uBA54\uC0E4)", zh: "\u767D\u7F8A\u5BAE (Mesha)" }, ruler: "Mars" },
  { en: "Taurus", sanskrit: "Vrishabha", label: { en: "Taurus (Vrishabha)", ja: "\u7261\u725B\u5EA7 (\u30F4\u30EA\u30B7\u30E3\u30D0)", ko: "\uD669\uC18C\uC790\uB9AC (\uBE0C\uB9AC\uC0E4\uBC14)", zh: "\u91D1\u725B\u5BAE (Vrishabha)" }, ruler: "Venus" },
  { en: "Gemini", sanskrit: "Mithuna", label: { en: "Gemini (Mithuna)", ja: "\u53CC\u5B50\u5EA7 (\u30DF\u30C8\u30A5\u30CA)", ko: "\uC30D\uB465\uC774\uC790\uB9AC (\uBBF8\uD22C\uB098)", zh: "\u96D9\u5B50\u5BAE (Mithuna)" }, ruler: "Mercury" },
  { en: "Cancer", sanskrit: "Karka", label: { en: "Cancer (Karka)", ja: "\u87F9\u5EA7 (\u30AB\u30EB\u30AB)", ko: "\uAC8C\uC790\uB9AC (\uCE74\uB974\uCE74)", zh: "\u5DE8\u87F9\u5BAE (Karka)" }, ruler: "Moon" },
  { en: "Leo", sanskrit: "Simha", label: { en: "Leo (Simha)", ja: "\u7345\u5B50\u5EA7 (\u30B7\u30F3\u30CF)", ko: "\uC0AC\uC790\uC790\uB9AC (\uC2EC\uD558)", zh: "\u7345\u5B50\u5BAE (Simha)" }, ruler: "Sun" },
  { en: "Virgo", sanskrit: "Kanya", label: { en: "Virgo (Kanya)", ja: "\u4E59\u5973\u5EA7 (\u30AB\u30F3\u30E4\u30FC)", ko: "\uCC98\uB140\uC790\uB9AC (\uCE78\uC57C)", zh: "\u8655\u5973\u5BAE (Kanya)" }, ruler: "Mercury" },
  { en: "Libra", sanskrit: "Tula", label: { en: "Libra (Tula)", ja: "\u5929\u79E4\u5EA7 (\u30C8\u30A5\u30E9\u30FC)", ko: "\uCC9C\uCE6D\uC790\uB9AC (\uD234\uB77C)", zh: "\u5929\u79E4\u5BAE (Tula)" }, ruler: "Venus" },
  { en: "Scorpio", sanskrit: "Vrishchika", label: { en: "Scorpio (Vrishchika)", ja: "\u880D\u5EA7 (\u30F4\u30EA\u30B7\u30E5\u30C1\u30AB)", ko: "\uC804\uAC08\uC790\uB9AC (\uBE0C\uB9AC\uC288\uCE58\uCE74)", zh: "\u5929\u880D\u5BAE (Vrishchika)" }, ruler: "Mars" },
  { en: "Sagittarius", sanskrit: "Dhanu", label: { en: "Sagittarius (Dhanu)", ja: "\u5C04\u624B\u5EA7 (\u30C0\u30CC)", ko: "\uC0AC\uC218\uC790\uB9AC (\uB2E4\uB204)", zh: "\u5C04\u624B\u5BAE (Dhanu)" }, ruler: "Jupiter" },
  { en: "Capricorn", sanskrit: "Makara", label: { en: "Capricorn (Makara)", ja: "\u5C71\u7F8A\u5EA7 (\u30DE\u30AB\u30E9)", ko: "\uC5FC\uC18C\uC790\uB9AC (\uB9C8\uCE74\uB77C)", zh: "\u6469\u7FAF\u5BAE (Makara)" }, ruler: "Saturn" },
  { en: "Aquarius", sanskrit: "Kumbha", label: { en: "Aquarius (Kumbha)", ja: "\u6C34\u74F6\u5EA7 (\u30AF\u30F3\u30D0)", ko: "\uBB3C\uBCD1\uC790\uB9AC (\uCFF0\uBC14)", zh: "\u6C34\u74F6\u5BAE (Kumbha)" }, ruler: "Saturn" },
  { en: "Pisces", sanskrit: "Meena", label: { en: "Pisces (Meena)", ja: "\u9B5A\u5EA7 (\u30DF\u30FC\u30CA)", ko: "\uBB3C\uACE0\uAE30\uC790\uB9AC (\uBBF8\uB098)", zh: "\u96D9\u9B5A\u5BAE (Meena)" }, ruler: "Jupiter" }
];
var NAKSHATRAS = [
  { name: "Ashwini", label: { en: "Ashwini", ja: "\u30A2\u30B7\u30E5\u30F4\u30A3\u30CB\u30FC (Ashwini)", ko: "\uC544\uC288\uBE44\uB2C8 (Ashwini)", zh: "\u99AC\u982D\u5BBF (Ashwini)" }, lord: "Ketu" },
  { name: "Bharani", label: { en: "Bharani", ja: "\u30D0\u30E9\u30CB\u30FC (Bharani)", ko: "\uBC14\uB77C\uB2C8 (Bharani)", zh: "\u5927\u9675\u5BBF (Bharani)" }, lord: "Venus" },
  { name: "Krittika", label: { en: "Krittika", ja: "\u30AF\u30EA\u30C3\u30C6\u30A3\u30AB\u30FC (Krittika)", ko: "\uD06C\uB9AC\uD2F0\uCE74 (Krittika)", zh: "\u6634\u5BBF (Krittika)" }, lord: "Sun" },
  { name: "Rohini", label: { en: "Rohini", ja: "\u30ED\u30FC\u30D2\u30CB\u30FC (Rohini)", ko: "\uB85C\uD788\uB2C8 (Rohini)", zh: "\u7562\u5BBF (Rohini)" }, lord: "Moon" },
  { name: "Mrigashira", label: { en: "Mrigashira", ja: "\u30E0\u30EA\u30AC\u30B7\u30E9\u30FC (Mrigashira)", ko: "\uBBC0\uB9AC\uAC00\uC2DC\uB77C (Mrigashira)", zh: "\u89DC\u5BBF (Mrigashira)" }, lord: "Mars" },
  { name: "Ardra", label: { en: "Ardra", ja: "\u30A2\u30FC\u30EB\u30C9\u30E9\u30FC (Ardra)", ko: "\uC544\uB974\uB4DC\uB77C (Ardra)", zh: "\u53C3\u5BBF (Ardra)" }, lord: "Rahu" },
  { name: "Punarvasu", label: { en: "Punarvasu", ja: "\u30D7\u30CA\u30EB\u30F4\u30A1\u30B9 (Punarvasu)", ko: "\uD478\uB098\uB974\uBC14\uC218 (Punarvasu)", zh: "\u4E95\u5BBF (Punarvasu)" }, lord: "Jupiter" },
  { name: "Pushya", label: { en: "Pushya", ja: "\u30D7\u30B7\u30E3 (Pushya)", ko: "\uD478\uC0E4 (Pushya)", zh: "\u9B3C\u5BBF (Pushya)" }, lord: "Saturn" },
  { name: "Ashlesha", label: { en: "Ashlesha", ja: "\u30A2\u30FC\u30B7\u30E5\u30EC\u30FC\u30B7\u30E3\u30FC (Ashlesha)", ko: "\uC544\uC290\uB808\uC0E4 (Ashlesha)", zh: "\u67F3\u5BBF (Ashlesha)" }, lord: "Mercury" },
  { name: "Magha", label: { en: "Magha", ja: "\u30DE\u30AC\u30FC (Magha)", ko: "\uB9C8\uAC00 (Magha)", zh: "\u661F\u5BBF (Magha)" }, lord: "Ketu" },
  { name: "Purva Phalguni", label: { en: "Purva Phalguni", ja: "\u30D7\u30FC\u30EB\u30F4\u30A1\u30FB\u30D1\u30EB\u30B0\u30CB\u30FC (Purva Phalguni)", ko: "\uD478\uB974\uBC14 \uD314\uAD6C\uB2C8 (Purva Phalguni)", zh: "\u5F35\u5BBF (Purva Phalguni)" }, lord: "Venus" },
  { name: "Uttara Phalguni", label: { en: "Uttara Phalguni", ja: "\u30A6\u30C3\u30BF\u30E9\u30FB\u30D1\u30EB\u30B0\u30CB\u30FC (Uttara Phalguni)", ko: "\uC6B0\uD0C0\uB77C \uD314\uAD6C\uB2C8 (Uttara Phalguni)", zh: "\u7FFC\u5BBF (Uttara Phalguni)" }, lord: "Sun" },
  { name: "Hasta", label: { en: "Hasta", ja: "\u30CF\u30B9\u30BF (Hasta)", ko: "\uD558\uC2A4\uD0C0 (Hasta)", zh: "\u8EEB\u5BBF (Hasta)" }, lord: "Moon" },
  { name: "Chitra", label: { en: "Chitra", ja: "\u30C1\u30C8\u30E9\u30FC (Chitra)", ko: "\uCE58\uD2B8\uB77C (Chitra)", zh: "\u89D2\u5BBF (Chitra)" }, lord: "Mars" },
  { name: "Swati", label: { en: "Swati", ja: "\u30B9\u30F4\u30A1\u30FC\u30C6\u30A3\u30FC (Swati)", ko: "\uC2A4\uC640\uD2F0 (Swati)", zh: "\u4EA2\u5BBF (Swati)" }, lord: "Rahu" },
  { name: "Vishakha", label: { en: "Vishakha", ja: "\u30F4\u30A3\u30B7\u30E3\u30FC\u30AB\u30FC (Vishakha)", ko: "\uBE44\uC0E4\uCE74 (Vishakha)", zh: "\u6C10\u5BBF (Vishakha)" }, lord: "Jupiter" },
  { name: "Anuradha", label: { en: "Anuradha", ja: "\u30A2\u30CC\u30E9\u30FC\u30C0\u30FC (Anuradha)", ko: "\uC544\uB204\uB77C\uB2E4 (Anuradha)", zh: "\u623F\u5BBF (Anuradha)" }, lord: "Saturn" },
  { name: "Jyeshtha", label: { en: "Jyeshtha", ja: "\u30B8\u30A7\u30FC\u30B7\u30E5\u30BF\u30FC (Jyeshtha)", ko: "\uC81C\uC288\uD0C0 (Jyeshtha)", zh: "\u5FC3\u5BBF (Jyeshtha)" }, lord: "Mercury" },
  { name: "Mula", label: { en: "Mula", ja: "\u30E0\u30FC\u30E9 (Mula)", ko: "\uBB3C\uB77C (Mula)", zh: "\u5C3E\u5BBF (Mula)" }, lord: "Ketu" },
  { name: "Purva Ashadha", label: { en: "Purva Ashadha", ja: "\u30D7\u30FC\u30EB\u30F4\u30A1\u30FB\u30A2\u30B7\u30E3\u30FC\u30C0\u30FC (Purva Ashadha)", ko: "\uD478\uB974\uBC14 \uC544\uC0E4\uB2E4 (Purva Ashadha)", zh: "\u7B95\u5BBF (Purva Ashadha)" }, lord: "Venus" },
  { name: "Uttara Ashadha", label: { en: "Uttara Ashadha", ja: "\u30A6\u30C3\u30BF\u30E9\u30FB\u30A2\u30B7\u30E3\u30FC\u30C0\u30FC (Uttara Ashadha)", ko: "\uC6B0\uD0C0\uB77C \uC544\uC0E4\uB2E4 (Uttara Ashadha)", zh: "\u6597\u5BBF (Uttara Ashadha)" }, lord: "Sun" },
  { name: "Shravana", label: { en: "Shravana", ja: "\u30B7\u30E5\u30E9\u30F4\u30A1\u30CA (Shravana)", ko: "\uC288\uB77C\uBC14\uB098 (Shravana)", zh: "\u5973\u5BBF (Shravana)" }, lord: "Moon" },
  { name: "Dhanishta", label: { en: "Dhanishta", ja: "\u30C0\u30CB\u30B7\u30E5\u30BF\u30FC (Dhanishta)", ko: "\uB2E4\uB2C8\uC288\uD0C0 (Dhanishta)", zh: "\u865B\u5BBF (Dhanishta)" }, lord: "Mars" },
  { name: "Shatabhisha", label: { en: "Shatabhisha", ja: "\u30B7\u30E3\u30BF\u30D3\u30B7\u30E3\u30FC (Shatabhisha)", ko: "\uC0E4\uD0C0\uBE44\uC0E4 (Shatabhisha)", zh: "\u5371\u5BBF (Shatabhisha)" }, lord: "Rahu" },
  { name: "Purva Bhadrapada", label: { en: "Purva Bhadrapada", ja: "\u30D7\u30FC\u30EB\u30F4\u30A1\u30FB\u30D0\u30FC\u30C9\u30E9\u30D1\u30C0\u30FC (Purva Bhadrapada)", ko: "\uD478\uB974\uBC14 \uBC14\uB4DC\uB77C\uD30C\uB2E4 (Purva Bhadrapada)", zh: "\u5BA4\u5BBF (Purva Bhadrapada)" }, lord: "Jupiter" },
  { name: "Uttara Bhadrapada", label: { en: "Uttara Bhadrapada", ja: "\u30A6\u30C3\u30BF\u30E9\u30FB\u30D0\u30FC\u30C9\u30E9\u30D1\u30C0\u30FC (Uttara Bhadrapada)", ko: "\uC6B0\uD0C0\uB77C \uBC14\uB4DC\uB77C\uD30C\uB2E4 (Uttara Bhadrapada)", zh: "\u58C1\u5BBF (Uttara Bhadrapada)" }, lord: "Saturn" },
  { name: "Revati", label: { en: "Revati", ja: "\u30EC\u30FC\u30F4\u30A1\u30C6\u30A3\u30FC (Revati)", ko: "\uB808\uBC14\uD2F0 (Revati)", zh: "\u594E\u5BBF (Revati)" }, lord: "Mercury" }
];
var VIMSHOTTARI_ORDER = [
  {
    lord: "Ketu",
    label: { en: "Ketu Mahadasha", ja: "\u30B1\u30FC\u30C8\u30A5\u671F\uFF087\u5E74\uFF09", ko: "\uCF00\uD22C \uB9C8\uD558\uB2E4\uC0E4 (7\uB144)", zh: "\u8A08\u90FD (Ketu)\u5927\u904B" },
    years: 7,
    theme: { en: "Detachment, sharp intuition & spiritual clarity", ja: "\u4E0D\u8981\u306A\u57F7\u7740\u3092\u624B\u653E\u3057\u3001\u76F4\u611F\u3068\u5185\u9762\u306E\u660E\u6670\u3055\u3092\u53D6\u308A\u623B\u3059\u6642\u671F\u3067\u3059", ko: "\uBD88\uD544\uC694\uD55C \uC9D1\uCC29\uC744 \uB0B4\uB824\uB193\uACE0 \uC9C1\uAD00\uACFC \uB0B4\uBA74\uC758 \uBA85\uB8CC\uD568\uC744 \uCC3E\uB294 \uC2DC\uAE30\uC608\uC694", zh: "\u65B7\u6368\u96E2\u3001\u76F4\u89BA\u89BA\u9192\u8207\u653E\u4E0B\u7121\u6548\u57F7\u5FF5" }
  },
  {
    lord: "Venus",
    label: { en: "Venus Mahadasha", ja: "\u91D1\u661F\uFF08\u30B7\u30E5\u30AF\u30E9\uFF09\u671F\uFF0820\u5E74\uFF09", ko: "\uAE08\uC131(\uC288\uD06C\uB77C) \uB9C8\uD558\uB2E4\uC0E4 (20\uB144)", zh: "\u91D1\u661F (Shukra)\u5927\u904B" },
    years: 20,
    theme: { en: "20-year prosperity cycle of abundance, love & creative reward", ja: "\u8C4A\u304B\u3055\u30FB\u7F8E\u610F\u8B58\u30FB\u30D1\u30FC\u30C8\u30CA\u30FC\u30B7\u30C3\u30D7\u3068\u5275\u9020\u7684\u6210\u679C\u304C\u82B1\u958B\u304F20\u5E74\u9593\u3067\u3059", ko: "\uC7AC\uBB3C, \uBBF8\uC801 \uAC10\uAC01, \uC0AC\uB791\uACFC \uCC3D\uC870\uC801 \uBCF4\uC0C1\uC774 \uD48D\uC131\uD558\uAC8C \uC5F4\uB9AC\uB294 20\uB144 \uB300\uC6B4\uC774\uC5D0\uC694", zh: "\u4E8C\u5341\u5E74\u8C50\u76DB\u5927\u904B\uFF1A\u8CA1\u5BCC\u3001\u7F8E\u611F\u3001\u95DC\u4FC2\u8207\u4EAB\u53D7\u5168\u9762\u5C55\u958B" }
  },
  {
    lord: "Sun",
    label: { en: "Sun Mahadasha", ja: "\u592A\u967D\uFF08\u30B9\u30FC\u30EA\u30E4\uFF09\u671F\uFF086\u5E74\uFF09", ko: "\uD0DC\uC591(\uC218\uB9AC\uC57C) \uB9C8\uD558\uB2E4\uC0E4 (6\uB144)", zh: "\u592A\u967D (Surya)\u5927\u904B" },
    years: 6,
    theme: { en: "Authority, visibility & leadership elevation", ja: "\u793E\u4F1A\u7684\u7ACB\u5834\u3084\u30EA\u30FC\u30C0\u30FC\u30B7\u30C3\u30D7\u3001\u81EA\u5DF1\u8868\u73FE\u306E\u8EF8\u304C\u78BA\u7ACB\u3059\u308B\u6642\u671F\u3067\u3059", ko: "\uC0AC\uD68C\uC801 \uC704\uC0C1\uACFC \uB9AC\uB354\uC2ED, \uC8FC\uB3C4\uAD8C\uC774 \uB69C\uB837\uD558\uAC8C \uD655\uB9BD\uB418\uB294 \uC2DC\uAE30\uC608\uC694", zh: "\u5730\u4F4D\u8E8D\u5347\u3001\u500B\u4EBA\u5A01\u671B\u8207\u4E3B\u5C0E\u6B0A\u78BA\u7ACB" }
  },
  {
    lord: "Moon",
    label: { en: "Moon Mahadasha", ja: "\u6708\uFF08\u30C1\u30E3\u30F3\u30C9\u30E9\uFF09\u671F\uFF0810\u5E74\uFF09", ko: "\uB2EC(\uCC2C\uB4DC\uB77C) \uB9C8\uD558\uB2E4\uC0E4 (10\uB144)", zh: "\u6708\u4EAE (Chandra)\u5927\u904B" },
    years: 10,
    theme: { en: "Public warmth, home roots & emotional fulfillment", ja: "\u5BFE\u4EBA\u904B\u306E\u6E29\u304B\u3055\u3001\u4F4F\u307E\u3044\u3084\u5BB6\u5EAD\u57FA\u76E4\u3001\u5FC3\u306E\u5145\u5B9F\u304C\u80B2\u307E\u308C\u308B10\u5E74\u9593\u3067\u3059", ko: "\uB300\uC911\uC801 \uCE5C\uD654\uB825\uACFC \uAC00\uC815\xB7\uBD80\uB3D9\uC0B0 \uAE30\uBC18, \uC815\uC11C\uC801 \uC548\uC815\uC774 \uC790\uB77C\uB294 10\uB144\uC774\uC5D0\uC694", zh: "\u4EBA\u7DE3\u89AA\u548C\u3001\u4E0D\u52D5\u7522\u8207\u60C5\u7DD2\u6ECB\u990A\u671F" }
  },
  {
    lord: "Mars",
    label: { en: "Mars Mahadasha", ja: "\u706B\u661F\uFF08\u30DE\u30F3\u30AC\u30E9\uFF09\u671F\uFF087\u5E74\uFF09", ko: "\uD654\uC131(\uB9DD\uAC08\uB77C) \uB9C8\uD558\uB2E4\uC0E4 (7\uB144)", zh: "\u706B\u661F (Mangala)\u5927\u904B" },
    years: 7,
    theme: { en: "Bold initiative, property moves & competitive drive", ja: "\u679C\u6562\u306A\u958B\u62D3\u529B\u3068\u5B9F\u884C\u529B\u3067\u8CC7\u7523\u30FB\u30AD\u30E3\u30EA\u30A2\u3092\u62BC\u3057\u4E0A\u3052\u308B\u52DD\u8CA0\u306E7\u5E74\u9593\u3067\u3059", ko: "\uACFC\uAC10\uD55C \uCD94\uC9C4\uB825\uACFC \uC2E4\uD589\uB825\uC73C\uB85C \uC790\uC0B0\xB7\uCEE4\uB9AC\uC5B4\uB97C \uB3CC\uD30C\uD558\uB294 \uC2B9\uBD80\uC758 7\uB144\uC774\uC5D0\uC694", zh: "\u5F37\u52E2\u958B\u62D3\u3001\u8CC7\u7522\u8B8A\u52D5\u8207\u9AD8\u80FD\u57F7\u884C\u6230" }
  },
  {
    lord: "Rahu",
    label: { en: "Rahu Mahadasha", ja: "\u30E9\u30FC\u30D5\u671F\uFF0818\u5E74\uFF09", ko: "\uB77C\uD6C4 \uB9C8\uD558\uB2E4\uC0E4 (18\uB144)", zh: "\u7F85\u777A (Rahu)\u5927\u904B" },
    years: 18,
    theme: { en: "18-year unconventional breakthrough, global reach & rapid ambition", ja: "\u6D77\u5916\u5C55\u958B\u3084\u7570\u5206\u91CE\u3078\u306E\u8D8A\u5883\u306A\u3069\u3001\u65E2\u5B58\u306E\u67A0\u3092\u8D85\u3048\u308B\u98DB\u8E8D\u304C\u8D77\u304D\u308B18\u5E74\u9593\u3067\u3059", ko: "\uD574\uC678 \uC9C4\uCD9C, \uBE44\uC804\uD1B5\uC801 \uC218\uC775, \uACFC\uAC10\uD55C \uD655\uC7A5\uACFC \uC57C\uB9DD\uC774 \uD3ED\uBC1C\uD558\uB294 18\uB144 \uB300\uC6B4\uC774\uC5D0\uC694", zh: "\u5341\u516B\u5E74\u8DE8\u754C\u7206\u885D\u671F\uFF1A\u51FA\u6D77\u3001\u975E\u50B3\u7D71\u8CA1\u8DEF\u8207\u5F37\u70C8\u91CE\u5FC3" }
  },
  {
    lord: "Jupiter",
    label: { en: "Jupiter Mahadasha", ja: "\u6728\u661F\uFF08\u30B0\u30EB\uFF09\u671F\uFF0816\u5E74\uFF09", ko: "\uBAA9\uC131(\uAD6C\uB8E8) \uB9C8\uD558\uB2E4\uC0E4 (16\uB144)", zh: "\u6728\u661F (Guru)\u5927\u904B" },
    years: 16,
    theme: { en: "16-year wisdom, mentors, expansion & durable prosperity", ja: "\u77E5\u6075\u30FB\u826F\u5E2B\u30FB\u4FE1\u7528\u3068\u6301\u7D9A\u7684\u306A\u8CA1\u904B\u304C\u3068\u3082\u306B\u62E1\u5927\u3059\u308B\u6075\u307E\u308C\u305F16\u5E74\u9593\u3067\u3059", ko: "\uC9C0\uD61C\uC640 \uADC0\uC778, \uC0AC\uD68C\uC801 \uC2E0\uB8B0\uC640 \uD0C4\uD0C4\uD55C \uC7AC\uBB3C \uAE30\uBC18\uC774 \uD568\uAED8 \uCEE4\uC9C0\uB294 16\uB144\uC774\uC5D0\uC694", zh: "\u5341\u516D\u5E74\u8CB4\u4EBA\u64F4\u5F35\u671F\uFF1A\u667A\u6167\u3001\u8CA1\u5EAB\u8207\u793E\u6703\u8072\u671B\u96D9\u8C50\u6536" }
  },
  {
    lord: "Saturn",
    label: { en: "Saturn Mahadasha", ja: "\u571F\u661F\uFF08\u30B7\u30E3\u30CB\uFF09\u671F\uFF0819\u5E74\uFF09", ko: "\uD1A0\uC131(\uC0E4\uB2C8) \uB9C8\uD558\uB2E4\uC0E4 (19\uB144)", zh: "\u571F\u661F (Shani)\u5927\u904B" },
    years: 19,
    theme: { en: "19-year mastery cycle rewarding discipline with lasting authority", ja: "\u898F\u5F8B\u3068\u7C98\u308A\u5F37\u3044\u52AA\u529B\u3092\u901A\u3058\u3066\u3001\u63FA\u308B\u304C\u306A\u3044\u5B9F\u529B\u3068\u6A29\u5A01\u3092\u7BC9\u304F19\u5E74\u9593\u3067\u3059", ko: "\uAFB8\uC900\uD55C \uB2E8\uB828\uACFC \uCC45\uC784\uAC10\uC744 \uD1B5\uD574 \uC27D\uAC8C \uBB34\uB108\uC9C0\uC9C0 \uC54A\uB294 \uC804\uBB38 \uAD8C\uC704\uB97C \uC138\uC6B0\uB294 19\uB144\uC774\uC5D0\uC694", zh: "\u5341\u4E5D\u5E74\u539A\u7A4D\u8584\u767C\u671F\uFF1A\u56B4\u683C\u8003\u9A57\u5F8C\u5EFA\u7ACB\u5805\u4E0D\u53EF\u6467\u7684\u8B77\u57CE\u6CB3" }
  },
  {
    lord: "Mercury",
    label: { en: "Mercury Mahadasha", ja: "\u6C34\u661F\uFF08\u30D6\u30C0\uFF09\u671F\uFF0817\u5E74\uFF09", ko: "\uC218\uC131(\uBD80\uB2E4) \uB9C8\uD558\uB2E4\uC0E4 (17\uB144)", zh: "\u6C34\u661F (Budha)\u5927\u904B" },
    years: 17,
    theme: { en: "17-year commercial intellect, writing, trade & scalable skills", ja: "\u77E5\u6027\u30FB\u767A\u4FE1\u30FB\u30D3\u30B8\u30CD\u30B9\u4EA4\u6E09\u3068\u5C02\u9580\u30B9\u30AD\u30EB\u306E\u53CE\u76CA\u5316\u304C\u4F38\u3073\u308B17\u5E74\u9593\u3067\u3059", ko: "\uBE44\uC988\uB2C8\uC2A4 \uC9C0\uC131, \uC18C\uD1B5\xB7\uAE00\uC4F0\uAE30, \uAC70\uB798\uC640 \uD655\uC7A5 \uAC00\uB2A5\uD55C \uC2A4\uD0AC\uC774 \uBE5B\uB098\uB294 17\uB144\uC774\uC5D0\uC694", zh: "\u5341\u4E03\u5E74\u5546\u696D\u667A\u6167\u671F\uFF1A\u6E9D\u901A\u3001\u79D1\u6280\u3001\u4EA4\u6613\u8207\u591A\u5143\u8B8A\u73FE" }
  }
];
var GRAHA_LABELS = {
  Sun: { en: "Sun", ja: "\u592A\u967D (\u30B9\u30FC\u30EA\u30E4)", ko: "\uD0DC\uC591 (\uC218\uB9AC\uC57C)", zh: "\u592A\u967D Surya" },
  Moon: { en: "Moon", ja: "\u6708 (\u30C1\u30E3\u30F3\u30C9\u30E9)", ko: "\uB2EC (\uCC2C\uB4DC\uB77C)", zh: "\u6708\u4EAE Chandra" },
  Mercury: { en: "Mercury", ja: "\u6C34\u661F (\u30D6\u30C0)", ko: "\uC218\uC131 (\uBD80\uB2E4)", zh: "\u6C34\u661F Budha" },
  Venus: { en: "Venus", ja: "\u91D1\u661F (\u30B7\u30E5\u30AF\u30E9)", ko: "\uAE08\uC131 (\uC288\uD06C\uB77C)", zh: "\u91D1\u661F Shukra" },
  Mars: { en: "Mars", ja: "\u706B\u661F (\u30DE\u30F3\u30AC\u30E9)", ko: "\uD654\uC131 (\uB9DD\uAC08\uB77C)", zh: "\u706B\u661F Mangala" },
  Jupiter: { en: "Jupiter", ja: "\u6728\u661F (\u30B0\u30EB)", ko: "\uBAA9\uC131 (\uAD6C\uB8E8)", zh: "\u6728\u661F Guru" },
  Saturn: { en: "Saturn", ja: "\u571F\u661F (\u30B7\u30E3\u30CB)", ko: "\uD1A0\uC131 (\uC0E4\uB2C8)", zh: "\u571F\u661F Shani" },
  Rahu: { en: "Rahu", ja: "\u30E9\u30FC\u30D5\uFF08\u5317\u4EA4\u70B9\uFF09", ko: "\uB77C\uD6C4 (\uBD81\uAD50\uC810)", zh: "\u7F85\u777A Rahu (\u5317\u4EA4)" },
  Ketu: { en: "Ketu", ja: "\u30B1\u30FC\u30C8\u30A5\uFF08\u5357\u4EA4\u70B9\uFF09", ko: "\uCF00\uD22C (\uB0A8\uAD50\uC810)", zh: "\u8A08\u90FD Ketu (\u5357\u4EA4)" }
};
function normDeg2(deg) {
  return (deg % 360 + 360) % 360;
}
function lahiriAyanamsa(date) {
  const jd = date.getTime() / 864e5 + 24405875e-1;
  const yearsSinceJ2000 = (jd - 2451545) / 365.25;
  return 23.8530556 + yearsSinceJ2000 * 50.2879695 / 3600;
}
function tropicalAscendant(date, lat, lng) {
  const time = Astronomy3.MakeTime(date);
  const gmstHours = Astronomy3.SiderealTime(time);
  const lstDeg = normDeg2(gmstHours * 15 + lng);
  const lstRad = lstDeg * Math.PI / 180;
  const latRad = lat * Math.PI / 180;
  const epsRad = 23.4392911 * Math.PI / 180;
  const y = Math.cos(lstRad);
  const x = -(Math.sin(lstRad) * Math.cos(epsRad) + Math.tan(latRad) * Math.sin(epsRad));
  return normDeg2(Math.atan2(y, x) * 180 / Math.PI);
}
function meanRahuTropical(date) {
  const jd = date.getTime() / 864e5 + 24405875e-1;
  const T = (jd - 2451545) / 36525;
  return normDeg2(125.04452 - 1934.136261 * T + 20708e-7 * T * T);
}
function navamsaSignIndex(lon) {
  const rIdx = Math.floor(lon / 30) % 12;
  const part = Math.min(8, Math.floor(lon % 30 / (30 / 9)));
  const elementGroup = rIdx % 4;
  const start = elementGroup === 0 ? 0 : elementGroup === 1 ? 9 : elementGroup === 2 ? 6 : 3;
  return (start + part) % 12;
}
function dasamsaSignIndex(lon) {
  const rIdx = Math.floor(lon / 30) % 12;
  const part = Math.min(9, Math.floor(lon % 30 / 3));
  const start = rIdx % 2 === 0 ? rIdx : (rIdx + 8) % 12;
  return (start + part) % 12;
}
function nakshatraFromSidereal(lon) {
  const span = 360 / 27;
  const idx = Math.floor(lon / span) % 27;
  const offset = lon - idx * span;
  const pada = Math.min(4, Math.floor(offset / (span / 4)) + 1);
  const fracRemaining = Math.max(0, 1 - offset / span);
  return { idx, pada, fracRemaining };
}
function calculateVedicChart(input, locale = "zh-hant", currentYear = 2026) {
  const utcMs = Date.UTC(input.year, input.month - 1, input.day, input.hour, input.minute) - input.utcOffsetHours * 36e5;
  const birthUtc = new Date(utcMs);
  const time = Astronomy3.MakeTime(birthUtc);
  const ayanamsa = lahiriAyanamsa(birthUtc);
  const tropAsc = tropicalAscendant(birthUtc, input.latitude, input.longitude);
  const sidAsc = normDeg2(tropAsc - ayanamsa);
  const lagnaIdx = Math.floor(sidAsc / 30) % 12;
  const lagnaMeta = RASHIS[lagnaIdx];
  const lagnaLabel = pickL(locale, lagnaMeta.label);
  const getSidLon = (body) => {
    const trop = body === Astronomy3.Body.Sun ? normDeg2(Astronomy3.SunPosition(time).elon) : normDeg2(Astronomy3.Ecliptic(Astronomy3.GeoVector(body, time, true)).elon);
    return normDeg2(trop - ayanamsa);
  };
  const rahuSid = normDeg2(meanRahuTropical(birthUtc) - ayanamsa);
  const ketuSid = normDeg2(rahuSid + 180);
  const rawBodies = [
    { graha: "Sun", lon: getSidLon(Astronomy3.Body.Sun) },
    { graha: "Moon", lon: getSidLon(Astronomy3.Body.Moon) },
    { graha: "Mercury", lon: getSidLon(Astronomy3.Body.Mercury) },
    { graha: "Venus", lon: getSidLon(Astronomy3.Body.Venus) },
    { graha: "Mars", lon: getSidLon(Astronomy3.Body.Mars) },
    { graha: "Jupiter", lon: getSidLon(Astronomy3.Body.Jupiter) },
    { graha: "Saturn", lon: getSidLon(Astronomy3.Body.Saturn) },
    { graha: "Rahu", lon: rahuSid },
    { graha: "Ketu", lon: ketuSid }
  ];
  const grahas = rawBodies.map((b) => {
    const rIdx = Math.floor(b.lon / 30) % 12;
    const house = (rIdx - lagnaIdx + 12) % 12 + 1;
    const nk = nakshatraFromSidereal(b.lon);
    return {
      graha: b.graha,
      label: GRAHA_LABELS[b.graha] ? pickL(locale, GRAHA_LABELS[b.graha]) : b.graha,
      rashi: RASHIS[rIdx].en,
      rashiLabel: pickL(locale, RASHIS[rIdx].label),
      degreeInRashi: Math.round(b.lon % 30 * 100) / 100,
      house,
      nakshatra: pickL(locale, NAKSHATRAS[nk.idx].label),
      pada: nk.pada
    };
  });
  const moonRaw = rawBodies[1];
  const moonNkInfo = nakshatraFromSidereal(moonRaw.lon);
  const moonNk = NAKSHATRAS[moonNkInfo.idx];
  const moonNkLabel = pickL(locale, moonNk.label);
  const moonNkLordLabel = GRAHA_LABELS[moonNk.lord] ? pickL(locale, GRAHA_LABELS[moonNk.lord]) : moonNk.lord;
  const startOrderIdx = VIMSHOTTARI_ORDER.findIndex((x) => x.lord === moonNk.lord);
  const dashas = [];
  let cursorYear = input.year + (input.month - 1) / 12;
  for (let i = 0; i < 9; i++) {
    const spec = VIMSHOTTARI_ORDER[(startOrderIdx + i) % 9];
    const duration = i === 0 ? spec.years * moonNkInfo.fracRemaining : spec.years;
    const startY = Math.round(cursorYear);
    const endY = Math.round(cursorYear + duration);
    const isCurrent = currentYear >= startY && currentYear <= endY;
    dashas.push({
      lord: spec.lord,
      lordLabel: pickL(locale, spec.label),
      startYear: startY,
      endYear: endY,
      years: Math.round(duration * 10) / 10,
      isCurrent,
      summary: pickL(locale, spec.theme)
    });
    cursorYear += duration;
  }
  const curIdx = dashas.findIndex((d) => d.isCurrent);
  const currentDasha = dashas[curIdx >= 0 ? curIdx : 1] || null;
  const nextDasha = dashas[(curIdx >= 0 ? curIdx : 1) + 1] || null;
  const byG = (name) => grahas.find((g) => g.graha === name);
  const sunG = byG("Sun");
  const moonG = byG("Moon");
  const mercG = byG("Mercury");
  const jupG = byG("Jupiter");
  const marsG = byG("Mars");
  const rahuG = byG("Rahu");
  const ketuG = byG("Ketu");
  const yogas = [];
  const moonJupDiff = (jupG.house - moonG.house + 12) % 12;
  if ([0, 3, 6, 9].includes(moonJupDiff)) {
    yogas.push({
      name: pickL(locale, {
        en: "Gajakesari Yoga (Elephant-Lion Prosperity)",
        ja: "\u30AC\u30B8\u30E3\u30B1\u30FC\u30B5\u30EA\u30FB\u30E8\u30FC\u30AC\uFF08\u7E41\u6804\u3068\u540D\u58F0\u306E\u5409\u76F8\uFF09",
        ko: "\uAC00\uC790\uCF00\uC0AC\uB9AC \uC694\uAC00 (\uBA85\uC608\uC640 \uD48D\uC694\uC758 \uAE38\uACA9)",
        zh: "\u8C61\u7345\u5409\u683C (Gajakesari Yoga)"
      }),
      summary: pickL(locale, {
        en: "Jupiter sits in a Kendra (1/4/7/10) from Moon \u2014 bestowing lasting reputation, wisdom, and resilient prosperity.",
        ja: "\u6708\u304B\u3089\u6728\u661F\u304C\u30B1\u30F3\u30C9\u30E9\uFF081/4/7/10\u5BA4\uFF09\u306B\u4F4D\u7F6E\u3057\u3001\u4FE1\u983C\u30FB\u77E5\u6075\u30FB\u9577\u671F\u7684\u306A\u7E41\u6804\u3092\u3082\u305F\u3089\u3059\u53E4\u5178\u5409\u76F8\u3067\u3059\u3002",
        ko: "\uB2EC\uC5D0\uC11C \uBAA9\uC131\uC774 \uCF04\uB4DC\uB77C(1\xB74\xB77\xB710\uD558\uC6B0\uC2A4)\uC5D0 \uC790\uB9AC\uD574 \uC624\uB79C \uD3C9\uD310, \uC9C0\uD61C, \uD0C4\uD0C4\uD55C \uC7AC\uBB3C \uAE30\uBC18\uC744 \uB3D5\uB294 \uB300\uD45C \uAE38\uACA9\uC774\uC5D0\uC694.",
        zh: "\u6728\u661F\u8207\u6708\u4EAE\u6210\u56DB\u89D2\u5409\u683C\uFF0C\u4E3B\u9AD8\u8CB4\u8072\u671B\u3001\u8CB4\u4EBA\u8B77\u4F51\u8207\u4E2D\u9577\u671F\u4E0D\u53EF\u52D5\u6416\u7684\u8CA1\u5BCC\u5E95\u76E4\u3002"
      })
    });
  }
  if (sunG.house === mercG.house) {
    yogas.push({
      name: pickL(locale, {
        en: "Budhaditya Yoga (Solar Intellect)",
        ja: "\u30D6\u30C0\u30A2\u30FC\u30C7\u30A3\u30C6\u30A3\u30E4\u30FB\u30E8\u30FC\u30AC\uFF08\u592A\u967D\xD7\u6C34\u661F\u306E\u77E5\u6027\u76F8\uFF09",
        ko: "\uBD80\uB2E4\uB514\uD2F0\uC57C \uC694\uAC00 (\uD0DC\uC591\xD7\uC218\uC131 \uC9C0\uC131 \uACA9)",
        zh: "\u65E5\u6C34\u667A\u6167\u683C (Budhaditya Yoga)"
      }),
      summary: pickL(locale, {
        en: "Sun and Mercury unite in the same Bhava \u2014 razor-sharp strategic intellect and high-value advisory power.",
        ja: "\u592A\u967D\u3068\u6C34\u661F\u304C\u540C\u3058\u30CF\u30A6\u30B9\u306B\u540C\u5EA7\u3057\u3001\u92ED\u3044\u5206\u6790\u529B\u30FB\u767A\u4FE1\u529B\u30FB\u5C02\u9580\u7684\u306A\u6A29\u5A01\u3092\u6388\u3051\u307E\u3059\u3002",
        ko: "\uD0DC\uC591\uACFC \uC218\uC131\uC774 \uAC19\uC740 \uD558\uC6B0\uC2A4\uC5D0 \uBAA8\uC5EC \uBA85\uC11D\uD55C \uBD84\uC11D\uB825, \uC124\uB4DD\uB825, \uC804\uBB38 \uAD8C\uC704\uB97C \uB354\uD574 \uC918\uC694.",
        zh: "\u592A\u967D\u8207\u6C34\u661F\u540C\u5BAE\u6703\u7167\uFF0C\u8CE6\u4E88\u6975\u5F37\u7684\u5546\u696D\u5206\u6790\u3001\u6E9D\u901A\u8868\u9054\u8207\u9AD8\u968E\u5C08\u696D\u6B0A\u5A01\u3002"
      })
    });
  }
  if (moonG.house === marsG.house) {
    yogas.push({
      name: pickL(locale, {
        en: "Chandra-Mangala Yoga (Wealth Drive)",
        ja: "\u30C1\u30E3\u30F3\u30C9\u30E9\u30FB\u30DE\u30F3\u30AC\u30E9\u30FB\u30E8\u30FC\u30AC\uFF08\u884C\u52D5\u529B\u3068\u8CA1\u904B\uFF09",
        ko: "\uCC2C\uB4DC\uB77C \uB9DD\uAC08\uB77C \uC694\uAC00 (\uCD94\uC9C4\uB825 \xB7 \uC7AC\uBB3C \uACA9)",
        zh: "\u6708\u706B\u8CA1\u5BCC\u683C (Chandra-Mangala Yoga)"
      }),
      summary: pickL(locale, {
        en: "Moon joins Mars \u2014 fierce earning drive and fast execution when emotions stay channeled.",
        ja: "\u6708\u3068\u706B\u661F\u304C\u540C\u5EA7\u3057\u3001\u5F37\u3044\u7A3C\u3050\u529B\u3068\u884C\u52D5\u529B\u3092\u767A\u63EE\u3057\u307E\u3059\u3002\u611F\u60C5\u7684\u306A\u5373\u65AD\u3092\u6291\u3048\u308B\u307B\u3069\u6210\u679C\u304C\u5B89\u5B9A\u3057\u307E\u3059\u3002",
        ko: "\uB2EC\uACFC \uD654\uC131\uC774 \uD568\uAED8 \uC790\uB9AC\uD574 \uAC15\uD55C \uC218\uC775 \uB3CC\uD30C\uB825\uACFC \uC2E4\uD589\uB825\uC744 \uC918\uC694. \uAC10\uC815\uC801 \uAE09\uBC1C\uC9C4\uB9CC \uC870\uC808\uD558\uBA74 \uC131\uACFC\uAC00 \uCEE4\uC694.",
        zh: "\u6708\u4EAE\u8207\u706B\u661F\u540C\u5BAE\uFF0C\u8CFA\u9322\u7206\u767C\u529B\u8207\u884C\u52D5\u9B44\u529B\u6975\u5F37\uFF0C\u5FCC\u60C5\u7DD2\u5316\u885D\u52D5\u6C7A\u7B56\u3002"
      })
    });
  }
  if (yogas.length === 0) {
    yogas.push({
      name: pickL(locale, {
        en: "Lagna-Dasha Compounding Axis",
        ja: "\u30E9\u30B0\u30CA \xD7 \u30C0\u30B7\u30E3\u30FC\u5805\u5B9F\u6210\u9577\u8EF8",
        ko: "\uB77C\uADF8\uB098 \xD7 \uB2E4\uC0E4 \uBCF5\uB9AC \uC131\uC7A5\uCD95",
        zh: "\u547D\u5BAE\xD7\u5927\u904B\u8907\u5229\u7D50\u69CB"
      }),
      summary: pickL(locale, {
        en: `${lagnaMeta.en} Lagna paired with ${moonNk.name} Moon builds wealth steadily through targeted specialization.`,
        ja: `${lagnaLabel}\u306E\u30E9\u30B0\u30CA\u3068${moonNkLabel}\u306E\u6708\u306E\u7D44\u307F\u5408\u308F\u305B\u306F\u3001\u5C02\u9580\u9818\u57DF\u3092\u7D5E\u3063\u3066\u30C0\u30B7\u30E3\u30FC\u306E\u6CE2\u306B\u4E57\u308B\u3053\u3068\u3067\u7740\u5B9F\u306B\u5B9F\u3092\u7D50\u3073\u307E\u3059\u3002`,
        ko: `${lagnaLabel} \uB77C\uADF8\uB098\uC640 ${moonNkLabel} \uB2EC\uC758 \uC870\uD569\uC740 \uC804\uBB38 \uBD84\uC57C\uB97C \uC881\uD600 \uB2E4\uC0E4 \uD750\uB984\uC5D0 \uC62C\uB77C\uD0C8 \uB54C \uAFB8\uC900\uD788 \uACB0\uC2E4\uC744 \uD0A4\uC6CC\uC694.`,
        zh: `\u4EE5${lagnaLabel}\u70BA\u547D\u5BAE\u3001\u6708\u4EAE\u843D${moonNkLabel}\uFF0C\u5C6C\u65BC\u9760\u7CBE\u6E96\u8CFD\u9053\u8207\u5927\u904B\u7BC0\u594F\u7A69\u6B65\u653E\u5927\u56DE\u5831\u7684\u5BE6\u5E79\u76E4\u3002`
      })
    });
  }
  const isManglik = [1, 4, 7, 8, 12].includes(marsG.house);
  const manglikStatus = isManglik ? pickL(locale, {
    en: `Manglik Active (Mars in House ${marsG.house})`,
    ja: `\u30DE\u30F3\u30B0\u30EA\u30C3\u30AF\u8A72\u5F53\uFF08\u706B\u661F\u304C\u7B2C${marsG.house}\u5BA4\uFF09`,
    ko: `\uB9C8\uAE00\uB9AD \uB3C4\uC0E4 \uD574\uB2F9 (\uD654\uC131 ${marsG.house}\uD558\uC6B0\uC2A4)`,
    zh: `\u706B\u661F\u843D\u7B2C ${marsG.house} \u5BAE\uFF08\u5E36 Manglik \u5F37\u5F35\u529B\u8A0A\u865F\uFF09`
  }) : pickL(locale, {
    en: `Non-Manglik (Mars in House ${marsG.house})`,
    ja: `\u975E\u30DE\u30F3\u30B0\u30EA\u30C3\u30AF\uFF08\u706B\u661F\u304C\u7B2C${marsG.house}\u5BA4\uFF09`,
    ko: `\uBE44\uB9C8\uAE00\uB9AD (\uD654\uC131 ${marsG.house}\uD558\uC6B0\uC2A4)`,
    zh: `\u975E Manglik \u6C96\u715E\uFF08\u706B\u661F\u843D\u7B2C ${marsG.house} \u5BAE\uFF09`
  });
  const traitCards = [
    {
      eyebrow: pickL(locale, {
        en: `Sidereal Lagna \xB7 ${lagnaLabel}`,
        ja: `\u30E9\u30B0\u30CA\uFF08\u6052\u661F\u4E0A\u6607\u5BAE\uFF09\xB7 ${lagnaLabel}`,
        ko: `\uD56D\uC131 \uB77C\uADF8\uB098 \xB7 ${lagnaLabel}`,
        zh: `\u6046\u661F\u4E0A\u5347 Lagna \xB7 ${lagnaLabel}`
      }),
      headline: pickL(locale, {
        en: "True sidereal rising shifts your chart ~24\xB0 from Western tropical",
        ja: `\u6B73\u5DEE ${ayanamsa.toFixed(2)}\xB0 \u3092\u88DC\u6B63\u3057\u305F\u672C\u6765\u306E\u6052\u661F\u30C1\u30E3\u30FC\u30C8`,
        ko: `\uC138\uCC28 ${ayanamsa.toFixed(2)}\xB0\uB97C \uBCF4\uC815\uD55C \uBCF8\uB798 \uD56D\uC131\uD669\uB3C4 \uCC28\uD2B8`,
        zh: `\u6263\u9664\u6B72\u5DEE ${ayanamsa.toFixed(2)}\xB0 \u5F8C\uFF0C\u9084\u539F\u4F60\u771F\u5BE6\u7684\u5370\u5EA6\u6046\u661F\u547D\u76E4`
      }),
      body: pickL(locale, {
        en: `Calculated with exact Lahiri Ayanamsa (${ayanamsa.toFixed(2)}\xB0). Your ${lagnaMeta.en} Ascendant sets your real Vedic life houses.`,
        ja: `\u30A4\u30F3\u30C9\u5360\u661F\u8853\u3067\u306F\u30E9\u30D2\u30EA\u30FB\u30A2\u30E4\u30CA\u30E0\u30B7\u30E3\u3067\u6B73\u5DEE\u3092\u5DEE\u3057\u5F15\u304D\u3001\u300C${lagnaLabel}\u300D\u3092\u7B2C1\u5BA4\u3068\u3057\u3066\u4EBA\u751F12\u9818\u57DF\u3092\u7CBE\u5BC6\u306B\u5272\u308A\u51FA\u3057\u307E\u3059\u3002`,
        ko: `\uC778\uB3C4 \uBCA0\uB515 \uC810\uC131\uC220\uC740 \uB77C\uD788\uB9AC \uC544\uC57C\uB0A8\uC0E4\uB85C \uC138\uCC28\uC6B4\uB3D9\uC744 \uBCF4\uC815\uD574 '${lagnaLabel}'\uC744(\uB97C) 1\uD558\uC6B0\uC2A4\uB85C \uC0BC\uC544 12\uAC1C \uC0B6\uC758 \uC601\uC5ED\uC744 \uBC30\uCE58\uD574\uC694.`,
        zh: `\u5370\u5EA6\u5420\u9640\u5360\u661F\u63A1\u7528 Lahiri \u6046\u661F\u9EC3\u9053\uFF08\u6BD4\u897F\u5360\u9000\u7D04 24\xB0\uFF09\uFF0C\u4EE5\u300C${lagnaLabel}\u300D\u5B9A\u5341\u4E8C\u5BAE\u8207\u771F\u5BE6\u4EBA\u751F\u4E3B\u6230\u5834\u3002`
      })
    },
    {
      eyebrow: pickL(locale, {
        en: `Janma Nakshatra \xB7 ${moonNkLabel} Pada ${moonNkInfo.pada}`,
        ja: `\u6708\u306E\u30CA\u30AF\u30B7\u30E3\u30C8\u30E9 \xB7 ${moonNkLabel} \u7B2C${moonNkInfo.pada}\u30D1\u30C0`,
        ko: `\uBCF8\uBA85 \uB098\uD06C\uC0E4\uD2B8\uB77C \xB7 ${moonNkLabel} ${moonNkInfo.pada}\uD30C\uB2E4`,
        zh: `\u672C\u547D\u6708\u5BBF \xB7 ${moonNkLabel} \u7B2C ${moonNkInfo.pada} \u5340`
      }),
      headline: pickL(locale, {
        en: `Your lunar mansion is ruled by ${moonNk.lord}`,
        ja: `\u652F\u914D\u661F\u300C${moonNkLordLabel}\u300D\u304C\u5FC3\u306E\u6838\u3068120\u5E74\u5468\u671F\u306E\u8D77\u70B9\u3092\u6C7A\u3081\u307E\u3059`,
        ko: `\uC9C0\uBC30 \uD589\uC131 '${moonNkLordLabel}'\uC774(\uAC00) \uB0B4\uBA74 \uAE30\uC9C8\uACFC 120\uB144 \uB300\uC6B4\uC758 \uCD9C\uBC1C\uC810\uC744 \uC5F4\uC5B4\uC694`,
        zh: `\u6708\u5BBF\u4E3B\u661F\u300C${moonNk.lord}\u300D\u638C\u7BA1\u4F60\u7684\u5167\u5FC3\u5E95\u8272\u8207 120 \u5E74\u5927\u904B\u8D77\u9EDE`
      }),
      body: pickL(locale, {
        en: "In Jyotish, your Moon's Nakshatra reveals your deepest psychological karma and anchors your entire 120-year Vimshottari timeline.",
        ja: "\u30A4\u30F3\u30C9\u5360\u661F\u8853\u3067\u306F\u6708\u306E27\u5BBF\uFF08\u30CA\u30AF\u30B7\u30E3\u30C8\u30E9\uFF09\u304C\u611F\u60C5\u306E\u50BE\u5411\u3084\u3054\u7E01\u3001120\u5E74\u30F4\u30A3\u30E0\u30B7\u30E7\u30C3\u30BF\u30EA\u30FB\u30C0\u30B7\u30E3\u30FC\u306E\u8D77\u70B9\u3068\u3057\u3066\u91CD\u8996\u3055\u308C\u307E\u3059\u3002",
        ko: "\uC870\uD2F0\uC26C\uC5D0\uC11C\uB294 \uD0DC\uC591\uBCF4\uB2E4 \uB2EC\uC774 \uBA38\uBB34\uB294 27 \uB098\uD06C\uC0E4\uD2B8\uB77C\uB97C \uD1B5\uD574 \uB0B4\uBA74 \uC695\uAD6C, \uC778\uC5F0\uC758 \uACB0, 120\uB144 \uBE54\uC1FC\uD0C0\uB9AC \uB300\uC6B4\uC758 \uD750\uB984\uC744 \uC77D\uC5B4\uC694.",
        zh: "\u5728\u5370\u5EA6\u5360\u661F\u4E2D\uFF0C\u6708\u4EAE\u843D\u5165\u7684 27 \u5BBF\uFF08Nakshatra\uFF09\u6BD4\u592A\u967D\u661F\u5EA7\u66F4\u80FD\u7CBE\u6E96\u9EDE\u7834\u4F60\u7684\u60C5\u7DD2\u6E34\u6C42\u3001\u59FB\u7DE3\u8207\u8CA1\u5EAB\u8D77\u843D\u3002"
      })
    },
    {
      eyebrow: pickL(locale, {
        en: `Active Mahadasha \xB7 ${currentDasha?.lordLabel} (${currentDasha?.startYear}\u2013${currentDasha?.endYear})`,
        ja: `\u73FE\u5728\u306E\u30DE\u30CF\u30C0\u30B7\u30E3\u30FC \xB7 ${currentDasha?.lordLabel}\uFF08${currentDasha?.startYear}\u301C${currentDasha?.endYear}\uFF09`,
        ko: `\uD604\uC7AC \uB9C8\uD558\uB2E4\uC0E4 \xB7 ${currentDasha?.lordLabel} (${currentDasha?.startYear}\u2013${currentDasha?.endYear})`,
        zh: `\u7576\u524D\u5927\u904B \xB7 ${currentDasha?.lordLabel}\uFF08${currentDasha?.startYear}\u2013${currentDasha?.endYear}\uFF09`
      }),
      headline: pickL(locale, {
        en: `Currently living inside your ${currentDasha?.lord} chapter`,
        ja: `\u3044\u307E\u306F\u300C${currentDasha?.lordLabel}\u300D\u306E\u7AE0\u3092\u6B69\u3093\u3067\u3044\u307E\u3059`,
        ko: `\uC9C0\uAE08\uC740 '${currentDasha?.lordLabel}' \uCC55\uD130\uB97C \uC9C0\uB098\uB294 \uC2DC\uAE30\uC608\uC694`,
        zh: `\u73FE\u6B63\u8655\u65BC\u300C${currentDasha?.lordLabel}\u300D\u6838\u5FC3\u7AE0\u7BC0`
      }),
      body: pickL(locale, {
        en: `${currentDasha?.summary} \u2014 preparing for your next major shift into ${nextDasha?.lord} (${nextDasha?.startYear}).`,
        ja: `${currentDasha?.summary}\u3002\u6B21\u306E\u5927\u304D\u306A\u8EE2\u63DB\u306F ${nextDasha?.startYear}\u5E74\u304B\u3089\u306E\u300C${nextDasha?.lordLabel}\u300D\u3067\u3059\u3002`,
        ko: `${currentDasha?.summary}. \uB2E4\uC74C \uD070 \uC804\uD658\uAE30\uB294 ${nextDasha?.startYear}\uB144\uC5D0 \uC2DC\uC791\uB418\uB294 '${nextDasha?.lordLabel}'\uC608\uC694.`,
        zh: `${currentDasha?.summary}\uFF1B\u4E26\u5C07\u929C\u63A5\u4E0B\u4E00\u6B65\u300C${nextDasha?.lordLabel}\uFF08${nextDasha?.startYear} \u8D77\uFF09\u300D\u3002`
      })
    }
  ];
  const karmicAxisHook = pickL(locale, {
    en: `Rahu sits in House ${rahuG.house} (${rahuG.rashi}) while Ketu sits in House ${ketuG.house} (${ketuG.rashi}) \u2014 this Rahu-Ketu axis is your exact worldly obsession vs. past-life autopilot. Unlock full karmic strategy & next ${nextDasha?.lord} Mahadasha handoff.`,
    ja: `\u30E9\u30FC\u30D5\u304C\u7B2C${rahuG.house}\u5BA4\uFF08${rahuG.rashiLabel}\uFF09\u3001\u30B1\u30FC\u30C8\u30A5\u304C\u7B2C${ketuG.house}\u5BA4\uFF08${ketuG.rashiLabel}\uFF09\u306B\u4F4D\u7F6E\u3057\u3066\u3044\u307E\u3059\u3002\u4ECA\u4E16\u3067\u5927\u304D\u304F\u4F38\u3070\u3059\u3079\u304D\u6311\u6226\u9818\u57DF\u3068\u3001\u6B21\u306E\u300C${nextDasha?.lordLabel}\u300D\u3078\u306E\u79FB\u884C\u6226\u7565\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
    ko: `\uB77C\uD6C4\uAC00 ${rahuG.house}\uD558\uC6B0\uC2A4(${rahuG.rashiLabel}), \uCF00\uD22C\uAC00 ${ketuG.house}\uD558\uC6B0\uC2A4(${ketuG.rashiLabel})\uC5D0 \uC790\uB9AC\uD574\uC694. \uC774\uBC88 \uC0DD\uC5D0 \uACFC\uAC10\uD788 \uD0A4\uC6CC\uC57C \uD560 \uC57C\uB9DD \uC601\uC5ED\uACFC \uB2E4\uC74C '${nextDasha?.lordLabel}' \uC804\uD658 \uC804\uB7B5\uC744 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
    zh: `\u5075\u6E2C\u5230\u696D\u529B\u5317\u4EA4\u300C\u7F85\u777A Rahu\u300D\u843D\u7B2C ${rahuG.house} \u5BAE\u3001\u5357\u4EA4\u300C\u8A08\u90FD Ketu\u300D\u843D\u7B2C ${ketuG.house} \u5BAE\u2014\u2014\u7F85\u777A\u6240\u5728\u662F\u4F60\u6B64\u751F\u6700\u6E34\u671B\u7A81\u7834\u537B\u6700\u6613\u8FF7\u5931\u7684\u91CE\u5FC3\u5834\uFF01\u89E3\u9396\u770B\u5B8C\u6574\u7F85\u8A08\u696D\u529B\u8655\u65B9\u8207\u4E0B\u4E00\u6B65\u5927\u904B\u63DB\u64CB\u3002`
  });
  const karmicAxisUnlocked = pickL(locale, {
    en: `Lean deliberately into House ${rahuG.house} (${rahuG.rashi}) growth\u2014it feels unfamiliar at first yet yields your biggest breakthroughs\u2014while using House ${ketuG.house} (${ketuG.rashi}) instincts as calm foundation rather than retreating into comfort.`,
    ja: `\u7B2C${rahuG.house}\u5BA4\uFF08${rahuG.rashiLabel}\uFF09\u306E\u30E9\u30FC\u30D5\u306F\u3001\u5C11\u3057\u80CC\u4F38\u3073\u3059\u308B\u6311\u6226\u306E\u5148\u306B\u6700\u5927\u306E\u30EA\u30BF\u30FC\u30F3\u304C\u7720\u308B\u9818\u57DF\u3067\u3059\u3002\u4E00\u65B9\u3001\u7B2C${ketuG.house}\u5BA4\uFF08${ketuG.rashiLabel}\uFF09\u306E\u30B1\u30FC\u30C8\u30A5\u306F\u81EA\u7136\u3068\u3053\u306A\u305B\u308B\u5F37\u307F\u3067\u3059\u304C\u3001\u5B88\u308A\u306B\u5165\u308A\u904E\u304E\u306A\u3044\u30D0\u30E9\u30F3\u30B9\u611F\u899A\u304C\u904B\u3092\u958B\u304D\u307E\u3059\u3002`,
    ko: `${rahuG.house}\uD558\uC6B0\uC2A4(${rahuG.rashiLabel}) \uB77C\uD6C4\uB294 \uCC98\uC74C\uC5D4 \uB0AF\uC124\uC5B4\uB3C4 \uAC00\uC7A5 \uD070 \uB3CC\uD30C\uC640 \uBCF4\uC0C1\uC774 \uC5F4\uB9AC\uB294 \uBB34\uB300\uC608\uC694. ${ketuG.house}\uD558\uC6B0\uC2A4(${ketuG.rashiLabel}) \uCF00\uD22C\uC758 \uC775\uC219\uD55C \uC7AC\uB2A5\uC740 \uB4E0\uB4E0\uD55C \uBC14\uB2E5\uC73C\uB85C \uC0BC\uB418 \uC548\uC8FC\uD558\uC9C0 \uC54A\uC744 \uB54C \uC6B4\uC774 \uD06C\uAC8C \uD2B8\uC5EC\uC694.`,
    zh: `\u7F85\u777A\u843D\u7B2C ${rahuG.house} \u5BAE\uFF08${rahuG.rashiLabel}\uFF09\u4EE3\u8868\u4F60\u6B64\u751F\u6700\u5927\u7D05\u5229\u4F86\u81EA\u8DE8\u51FA\u8212\u9069\u5708\u3001\u4E3B\u52D5\u6436\u4F54\u8A72\u5BAE\u821E\u53F0\uFF1B\u8A08\u90FD\u843D\u7B2C ${ketuG.house} \u5BAE\uFF08${ketuG.rashiLabel}\uFF09\u662F\u4F60\u5929\u751F\u64C5\u9577\u4F46\u904E\u5EA6\u4F9D\u8CF4\u6703\u505C\u6EEF\u7684\u6163\u6027\u5340\u3002\u5169\u6975\u5E73\u8861\u5373\u80FD\u628A\u5927\u904B\u63A8\u4E0A\u9AD8\u5CF0\u3002`
  });
  const domainScores = [
    {
      id: "nakshatraCore",
      label: pickL(locale, {
        en: "Nakshatra & Lagna Stature",
        ja: "\u30CA\u30AF\u30B7\u30E3\u30C8\u30E9\uFF06\u30E9\u30B0\u30CA\u306E\u683C",
        ko: "\uB098\uD06C\uC0E4\uD2B8\uB77C \xB7 \uB77C\uADF8\uB098 \uAE30\uC6B4",
        zh: "\u6708\u5BBF\u6C23\u5834\u8207\u547D\u5BAE\u683C\u5C40"
      }),
      freePreview: true,
      score: Math.min(91, 68 + yogas.length * 8),
      tierLabel: pickL(locale, { en: "Strong Edge", ja: "\u5F37\u307F\u3042\u308A", ko: "\uAC15\uC810", zh: "\u6709\u512A\u52E2" }),
      curiosityHook: "",
      unlockedDetail: pickL(locale, {
        en: `${moonNk.name} Moon + ${lagnaMeta.en} Lagna (${yogas[0]?.name}) gives distinct karmic stamina.`,
        ja: `\u6708\u300C${moonNkLabel}\u300D\u3068\u30E9\u30B0\u30CA\u300C${lagnaLabel}\u300D\uFF08${yogas[0]?.name}\uFF09\u306E\u7D44\u307F\u5408\u308F\u305B\u304C\u3001\u78BA\u304B\u306A\u5C02\u9580\u6027\u3068\u5F15\u304D\u7ACB\u3066\u904B\u3092\u3082\u305F\u3089\u3057\u307E\u3059\u3002`,
        ko: `\uB2EC '${moonNkLabel}'\uACFC \uB77C\uADF8\uB098 '${lagnaLabel}'(${yogas[0]?.name}) \uC870\uD569\uC774 \uB69C\uB837\uD55C \uC874\uC7AC\uAC10\uACFC \uADC0\uC778 \uC6B4\uC744 \uB9CC\uB4E4\uC5B4 \uC918\uC694.`,
        zh: `\u6708\u4EAE\u300C${moonNkLabel}\u300D\u914D\u547D\u5BAE\u300C${lagnaLabel}\u300D\uFF08\u547D\u4E2D${yogas[0]?.name}\uFF09\uFF0C\u81EA\u5E36\u9BAE\u660E\u5C08\u696D\u8B58\u5225\u5EA6\u8207\u8CB4\u4EBA\u78C1\u5834\u3002`
      }),
      actionSteps: [
        pickL(locale, {
          en: "Align major launches with your active Mahadasha lord's themes.",
          ja: `\u73FE\u5728\u306E\u300C${currentDasha?.lordLabel}\u300D\u306E\u30C6\u30FC\u30DE\u306B\u6CBF\u3063\u305F\u76EE\u6A19\u8A2D\u5B9A\u304C\u6700\u3082\u8FFD\u3044\u98A8\u3092\u5F97\u3089\u308C\u307E\u3059\u3002`,
          ko: `\uD604\uC7AC '${currentDasha?.lordLabel}' \uC8FC\uC81C\uC5D0 \uB9DE\uCDB0 \uD575\uC2EC \uBAA9\uD45C\uB97C \uC7A1\uC73C\uBA74 \uD6E8\uC52C \uC21C\uD0C4\uD574\uC694.`,
          zh: `\u628A\u6838\u5FC3\u76EE\u6A19\u5C0D\u6E96\u7576\u524D\u300C${currentDasha?.lordLabel}\u300D\u4E3B\u984C\u63A8\u9032\uFF0C\u9806\u6D41\u501F\u52E2\u6700\u7701\u529B\u3002`
        }),
        pickL(locale, {
          en: "Leverage your detected Yoga rather than competing in crowded generic tracks.",
          ja: `\u300C${yogas[0]?.name}\u300D\u306E\u5F37\u307F\u3092\u6D3B\u304B\u3057\u3001\u72EC\u81EA\u6027\u306E\u9AD8\u3044\u30DD\u30B8\u30B7\u30E7\u30F3\u3092\u7BC9\u304D\u307E\u3057\u3087\u3046\u3002`,
          ko: `'${yogas[0]?.name}'\uC758 \uC7A5\uC810\uC744 \uC0B4\uB824 \uACBD\uC7C1\uC774 \uB35C\uD55C \uB098\uB9CC\uC758 \uC804\uBB38 \uD3EC\uC9C0\uC158\uC744 \uAD6C\uCD95\uD558\uC138\uC694.`,
          zh: `\u653E\u5927\u547D\u76E4\u300C${yogas[0]?.name}\u300D\u512A\u52E2\uFF0C\u5EFA\u7ACB\u5DEE\u7570\u5316\u5C08\u696D\u58C1\u58D8\u3002`
        })
      ]
    },
    {
      id: "marriageManglik",
      label: pickL(locale, {
        en: "Marriage & Manglik Harmony",
        ja: "\u7D50\u5A5A\u904B\u30FB\u30DE\u30F3\u30B0\u30EA\u30C3\u30AF\u5224\u5B9A",
        ko: "\uACB0\uD63C\uC6B4 \xB7 \uB9C8\uAE00\uB9AD(\uD654\uC131\uC0B4) \uC870\uD654",
        zh: "\u5A5A\u59FB\u59FB\u7DE3\u8207 Manglik \u6AA2\u6E2C"
      }),
      freePreview: false,
      score: isManglik ? 63 : 78,
      tierLabel: isManglik ? pickL(locale, { en: "High Intensity", ja: "\u30A8\u30CD\u30EB\u30AE\u30FC\u5F37", ko: "\uAC15\uD55C \uC5D0\uB108\uC9C0", zh: "\u9AD8\u5F35\u529B" }) : pickL(locale, { en: "Harmonious", ja: "\u7A4F\u3084\u304B\u30FB\u8ABF\u548C", ko: "\uC870\uD654", zh: "\u548C\u8AE7" }),
      curiosityHook: pickL(locale, {
        en: `${manglikStatus} \u2014 unlock how Mars in House ${marsG.house} impacts marriage timing, partner temperament & conflict balance.`,
        ja: `${manglikStatus}\u3002\u7B2C${marsG.house}\u5BA4\u306E\u706B\u661F\u304C\u5A5A\u671F\u3084\u30D1\u30FC\u30C8\u30CA\u30FC\u3068\u306E\u8DDD\u96E2\u611F\u3001\u885D\u7A81\u306E\u93AE\u3081\u65B9\u306B\u3069\u3046\u50CD\u304F\u304B\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `${manglikStatus}. ${marsG.house}\uD558\uC6B0\uC2A4 \uD654\uC131\uC774 \uACB0\uD63C \uC2DC\uAE30, \uC0C1\uB300 \uAE30\uC9C8, \uAC08\uB4F1 \uD574\uACB0 \uBC29\uC2DD\uC5D0 \uBBF8\uCE58\uB294 \uC601\uD5A5\uC744 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `${manglikStatus}\u2014\u2014\u706B\u661F\u843D\u7B2C ${marsG.house} \u5BAE\u5C0D\u4F60\u7684\u5A5A\u671F\u7BC0\u594F\u3001\u4F34\u4FB6\u5F37\u52E2\u5EA6\u8207\u89AA\u5BC6\u78E8\u5408\u6709\u4F55\u95DC\u9375\u5F71\u97FF\uFF1F\u89E3\u9396\u770B\u5B8C\u6574\u8A55\u5206\u8207\u5C0D\u7B56`
      }),
      unlockedDetail: isManglik ? pickL(locale, {
        en: "Mars in an intense relational house brings fierce passion and directness\u2014pair with a confident, emotionally mature partner rather than someone passive.",
        ja: "\u30DE\u30F3\u30B0\u30EA\u30C3\u30AF\u306F\u4E0D\u904B\u306E\u5370\u3067\u306F\u306A\u304F\u3001\u611B\u60C5\u306E\u60C5\u71B1\u3068\u7387\u76F4\u3055\u304C\u5F37\u3044\u914D\u7F6E\u3067\u3059\u3002\u81EA\u7ACB\u3057\u3066\u5BFE\u7B49\u306B\u5411\u304D\u5408\u3048\u308B\u6210\u719F\u3057\u305F\u30D1\u30FC\u30C8\u30CA\u30FC\u3068\u597D\u76F8\u6027\u3067\u3059\u3002",
        ko: "\uB9C8\uAE00\uB9AD \uBC30\uCE58\uB294 \uD749\uC0B4\uC774 \uC544\uB2C8\uB77C \uC0AC\uB791\uC5D0 \uC5F4\uC815\uC801\uC774\uACE0 \uC9C1\uC120\uC801\uC778 \uC5D0\uB108\uC9C0\uB97C \uB73B\uD574\uC694. \uC8FC\uAD00\uC774 \uB69C\uB837\uD558\uACE0 \uC131\uC219\uD558\uAC8C \uB300\uD654\uD560 \uC218 \uC788\uB294 \uC0C1\uB300\uC640 \uC544\uC8FC \uC798 \uB9DE\uC544\uC694.",
        zh: "\u706B\u661F\u843D\u5F37\u5F35\u529B\u5BAE\u4F4D\u4E26\u975E\u524B\u5A5A\uFF0C\u800C\u662F\u4EE3\u8868\u4F60\u5728\u611F\u60C5\u88E1\u611B\u618E\u5206\u660E\u3001\u7BC0\u594F\u76F4\u63A5\u2014\u2014\u6700\u5B9C\u9078\u64C7\u7368\u7ACB\u6709\u64D4\u7576\u3001\u4E0D\u51B7\u6230\u9003\u907F\u7684\u6210\u719F\u4F34\u4FB6\u3002"
      }) : pickL(locale, {
        en: "Balanced Mars placement supports calm partnership longevity once values align.",
        ja: "\u706B\u661F\u306E\u914D\u7F6E\u304C\u7A4F\u3084\u304B\u3067\u3001\u4FA1\u5024\u89B3\u304C\u5408\u3046\u76F8\u624B\u3068\u843D\u3061\u7740\u3044\u305F\u9577\u671F\u95A2\u4FC2\u3092\u7BC9\u304D\u3084\u3059\u3044\u7D20\u5730\u304C\u3042\u308A\u307E\u3059\u3002",
        ko: "\uD654\uC131 \uBC30\uCE58\uAC00 \uCC28\uBD84\uD574 \uAC00\uCE58\uAD00\uC774 \uB9DE\uB294 \uC0C1\uB300\uC640 \uC624\uB798\uB3C4\uB85D \uC548\uC815\uC801\uC778 \uAD00\uACC4\uB97C \uC720\uC9C0\uD558\uAE30 \uC88B\uC740 \uBC14\uD0D5\uC774\uC5D0\uC694.",
        zh: "\u706B\u661F\u914D\u7F6E\u5E73\u548C\uFF0C\u89AA\u5BC6\u95DC\u4FC2\u5E95\u76E4\u7A69\u5065\uFF0C\u91CD\u8996\u751F\u6D3B\u79E9\u5E8F\u8207\u76F8\u4E92\u5C0A\u91CD\u5373\u53EF\u9577\u4E45\u3002"
      }),
      actionSteps: [
        pickL(locale, {
          en: "Channel Mars energy into shared ambitions rather than domestic power struggles.",
          ja: "\u706B\u661F\u306E\u884C\u52D5\u529B\u306F\u5BB6\u5EAD\u5185\u306E\u4E3B\u5C0E\u6A29\u4E89\u3044\u3067\u306F\u306A\u304F\u3001\u4E8C\u4EBA\u306E\u5171\u540C\u76EE\u6A19\u3078\u5411\u3051\u308B\u3068\u7D46\u304C\u6DF1\u307E\u308A\u307E\u3059\u3002",
          ko: "\uD654\uC131\uC758 \uAC15\uD55C \uCD94\uC9C4\uB825\uC744 \uC9D1\uC548 \uC8FC\uB3C4\uAD8C \uB2E4\uD23C\uBCF4\uB2E4 \uB450 \uC0AC\uB78C\uC758 \uACF5\uB3D9 \uBAA9\uD45C\uC5D0 \uC368 \uBCF4\uC138\uC694.",
          zh: "\u628A\u706B\u661F\u7684\u5F37\u5927\u63A8\u9032\u529B\u7528\u5728\u5171\u540C\u4E8B\u696D\u6216\u76EE\u6A19\u4E0A\uFF0C\u5225\u62FF\u4F86\u5728\u751F\u6D3B\u5C0F\u4E8B\u4E0A\u8F03\u52C1\u3002"
        }),
        pickL(locale, {
          en: "Clarify long-term roles and financial alignment before marriage.",
          ja: "\u7D50\u5A5A\u3084\u540C\u5C45\u306E\u524D\u306B\u5BB6\u8A08\u3068\u5F79\u5272\u5206\u62C5\u3092\u900F\u660E\u306B\u3057\u3066\u304A\u304F\u3068\u3001\u9577\u304F\u5B89\u5B9A\u3057\u305F\u95A2\u4FC2\u306B\u306A\u308A\u307E\u3059\u3002",
          ko: "\uACB0\uD63C\xB7\uB3D9\uAC70 \uC804\uC5D0 \uC7AC\uBB34\uC640 \uC5ED\uD560 \uBD84\uB2F4 \uAE30\uC900\uC744 \uBBF8\uB9AC \uB9DE\uCDB0 \uB450\uBA74 \uD6E8\uC52C \uB4E0\uB4E0\uD574\uC694.",
          zh: "\u78BA\u8A8D\u95DC\u4FC2\u524D\u5148\u628A\u8CA1\u52D9\u8207\u5BB6\u5EAD\u754C\u7DDA\u8AC7\u900F\uFF0C\u95DC\u4FC2\u6700\u7A69\u3002"
        })
      ]
    },
    {
      id: "dhanWealth",
      label: pickL(locale, {
        en: "Dhan Yoga & Wealth Growth",
        ja: "\u30C0\u30CA\u30FB\u30E8\u30FC\u30AC\uFF06\u8CC7\u7523\u62E1\u5927\u904B",
        ko: "\uB2E4\uB098 \uC694\uAC00 \xB7 \uC7AC\uBB3C \uC131\uC7A5\uB825",
        zh: "\u5420\u9640\u8CA1\u5BCC\u8207\u8CC7\u7522\u64F4\u5F35"
      }),
      freePreview: false,
      score: [2, 5, 9, 11].includes(jupG.house) ? 84 : 71,
      tierLabel: [2, 5, 9, 11].includes(jupG.house) ? pickL(locale, { en: "Strong Edge", ja: "\u5F37\u307F\u3042\u308A", ko: "\uAC15\uC810", zh: "\u6709\u512A\u52E2" }) : pickL(locale, { en: "Solid", ja: "\u5805\u8ABF", ko: "\uC548\uC815", zh: "\u7A69\u5065" }),
      curiosityHook: pickL(locale, {
        en: `Jupiter sits in House ${jupG.house} while your active ${currentDasha?.lord} Dasha shapes cashflow \u2014 unlock peak wealth periods & asset rules.`,
        ja: `\u6728\u661F\u304C\u7B2C${jupG.house}\u5BA4\u306B\u3042\u308A\u3001\u73FE\u5728\u306E\u300C${currentDasha?.lordLabel}\u300D\u3068\u9023\u52D5\u3057\u3066\u3044\u307E\u3059\u3002\u8CC7\u7523\u304C\u5927\u304D\u304F\u4F38\u3073\u308B\u6642\u671F\u3068\u5B88\u308A\u65B9\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `\uBAA9\uC131\uC774 ${jupG.house}\uD558\uC6B0\uC2A4\uC5D0 \uC790\uB9AC\uD558\uACE0 \uD604\uC7AC '${currentDasha?.lordLabel}'\uC640 \uB9DE\uBB3C\uB824 \uC788\uC5B4\uC694. \uC7AC\uBB3C\uC774 \uBCF8\uACA9\uC801\uC73C\uB85C \uCEE4\uC9C0\uB294 \uC2DC\uAE30\uC640 \uC6D0\uCE59\uC744 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `\u6728\u661F\u843D\u7B2C ${jupG.house} \u5BAE\u758A\u52A0\u300C${currentDasha?.lordLabel}\u300D\u2014\u2014\u4F60\u7684\u5927\u7B46\u8CC7\u7522\u7D2F\u7A4D\u843D\u5728\u54EA\u4E00\u6BB5\u5927\u904B\uFF1F\u89E3\u9396\u770B\u8CA1\u5BCC\u5F97\u5206\u8207\u5BE6\u64CD\u6CD5\u5247`
      }),
      unlockedDetail: pickL(locale, {
        en: `Jupiter in House ${jupG.house} expands wealth through wisdom, advisory, or structured ownership; compound gains during Jupiter/Venus/Mercury sub-periods.`,
        ja: `\u7B2C${jupG.house}\u5BA4\u306E\u6728\u661F\u306F\u3001\u5C02\u9580\u77E5\u8B58\u30FB\u4FE1\u7528\u30FB\u9577\u671F\u4FDD\u6709\u3092\u901A\u3058\u3066\u7740\u5B9F\u306B\u8CA1\u3092\u80B2\u307F\u307E\u3059\u3002\u77ED\u671F\u6295\u6A5F\u3088\u308A\u898F\u5F8B\u3042\u308B\u8907\u5229\u904B\u7528\u304C\u597D\u76F8\u6027\u3067\u3059\u3002`,
        ko: `${jupG.house}\uD558\uC6B0\uC2A4 \uBAA9\uC131\uC740 \uC804\uBB38 \uC9C0\uC2DD, \uC2E0\uB8B0, \uCCB4\uACC4\uC801\uC778 \uC790\uC0B0 \uBCF4\uC720\uB97C \uD1B5\uD574 \uC7AC\uBB3C\uC744 \uD0A4\uC6CC \uC918\uC694. \uB2E8\uD0C0\uBCF4\uB2E4 \uADDC\uC728 \uC788\uB294 \uBCF5\uB9AC \uCD95\uC801\uC774 \uD6E8\uC52C \uC720\uB9AC\uD574\uC694.`,
        zh: `\u6728\u661F\u7B2C ${jupG.house} \u5BAE\u70BA\u4F60\u5E36\u4F86\u6B63\u7D71\u8CB4\u4EBA\u8207\u77E5\u8B58\u8907\u5229\u8CA1\uFF0C\u914D\u5408\u5927\u904B\u7BC0\u594F\u505A\u9577\u671F\u8CC7\u7522\u914D\u7F6E\u52DD\u7387\u9060\u9AD8\u65BC\u77ED\u7DDA\u6295\u6A5F\u3002`
      }),
      actionSteps: [
        pickL(locale, {
          en: `Focus capital on compounding skills and assets tied to House ${jupG.house}.`,
          ja: `\u6728\u661F\u306E\u3042\u308B\u7B2C${jupG.house}\u5BA4\u306E\u30C6\u30FC\u30DE\u306B\u6CBF\u3063\u305F\u5C02\u9580\u6027\u3068\u4FE1\u7528\u8CC7\u7523\u3092\u512A\u5148\u3057\u3066\u80B2\u3066\u307E\u3057\u3087\u3046\u3002`,
          ko: `\uBAA9\uC131\uC774 \uC790\uB9AC\uD55C ${jupG.house}\uD558\uC6B0\uC2A4 \uBD84\uC57C\uC758 \uC804\uBB38\uC131\uACFC \uD3C9\uD310 \uC790\uC0B0\uC5D0 \uC9D1\uC911 \uD22C\uC790\uD558\uC138\uC694.`,
          zh: `\u570D\u7E5E\u6728\u661F\u7B2C ${jupG.house} \u5BAE\u5C0D\u61C9\u9818\u57DF\u6DF1\u8015\u9AD8\u6BDB\u5229\u4E3B\u696D\u8207\u500B\u4EBA\u4FE1\u8B7D\u8CC7\u7522\u3002`
        }),
        pickL(locale, {
          en: "Avoid impulsive Rahu-driven speculation without downside caps.",
          ja: "\u30E9\u30FC\u30D5\u306E\u5F71\u97FF\u306B\u3088\u308B\u904E\u5EA6\u306A\u30EC\u30D0\u30EC\u30C3\u30B8\u6295\u6A5F\u3092\u907F\u3051\u3001\u640D\u5931\u4E0A\u9650\u3092\u5E38\u306B\u8A2D\u3051\u3066\u304F\u3060\u3055\u3044\u3002",
          ko: "\uB77C\uD6C4\uC758 \uCDA9\uB3D9\uC5D0 \uD754\uB4E4\uB9B0 \uACE0\uC704\uD5D8 \uD22C\uAE30\uB97C \uD53C\uD558\uACE0 \uD56D\uC0C1 \uC190\uC2E4 \uC0C1\uD55C\uC744 \uC9C0\uCF1C \uC8FC\uC138\uC694.",
          zh: "\u907F\u958B\u7F85\u777A\u9A45\u52D5\u7684\u9AD8\u69D3\u687F\u77ED\u671F\u6295\u6A5F\uFF0C\u5805\u6301\u7D00\u5F8B\u8907\u5229\u3002"
        })
      ]
    },
    {
      id: "karmaCareer",
      label: pickL(locale, {
        en: "Karma & Vocational Stature",
        ja: "\u5929\u8077\u30FB\u30AD\u30E3\u30EA\u30A2\u5230\u9054\u70B9",
        ko: "\uCC9C\uC9C1 \xB7 \uCEE4\uB9AC\uC5B4 \uC0AC\uD68C\uC801 \uC704\uC0C1",
        zh: "\u5929\u8077\u4E8B\u696D\u8207\u793E\u6703\u6B0A\u5A01"
      }),
      freePreview: false,
      score: 77,
      tierLabel: pickL(locale, { en: "Strong Edge", ja: "\u5F37\u307F\u3042\u308A", ko: "\uAC15\uC810", zh: "\u6709\u512A\u52E2" }),
      curiosityHook: pickL(locale, {
        en: `Rahu in House ${rahuG.house} signals an unconventional career leap \u2014 unlock exact industries & next ${nextDasha?.lord} Dasha transition.`,
        ja: `\u7B2C${rahuG.house}\u5BA4\u306E\u30E9\u30FC\u30D5\u306F\u578B\u7834\u308A\u306A\u30AD\u30E3\u30EA\u30A2\u98DB\u8E8D\u3092\u793A\u5506\u3057\u3066\u3044\u307E\u3059\u3002\u9069\u8077\u9818\u57DF\u3068${nextDasha?.startYear}\u5E74\u306E\u5927\u904B\u8EE2\u63DB\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `${rahuG.house}\uD558\uC6B0\uC2A4 \uB77C\uD6C4\uB294 \uAE30\uC874\uC758 \uD2C0\uC744 \uAE68\uB294 \uCEE4\uB9AC\uC5B4 \uB3C4\uC57D\uC744 \uC2DC\uC0AC\uD574\uC694. \uC720\uB9DD \uBD84\uC57C\uC640 ${nextDasha?.startYear}\uB144 \uB300\uC6B4 \uC804\uD658\uC744 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `\u7F85\u777A\u843D\u7B2C ${rahuG.house} \u5BAE\u6697\u793A\u975E\u50B3\u7D71\u8DE8\u754C\u7834\u5C40\u6A5F\u6703\u2014\u2014\u89E3\u9396\u770B\u6700\u9069\u5408\u4F60\u7684\u9AD8\u56DE\u5831\u8CFD\u9053\u8207 ${nextDasha?.startYear} \u5927\u904B\u8F49\u6298`
      }),
      unlockedDetail: pickL(locale, {
        en: "Your chart rewards original expertise and global/cross-domain positioning rather than rigid seniority ladders.",
        ja: "\u5E74\u529F\u5E8F\u5217\u306E\u67A0\u306B\u53CE\u307E\u308B\u3088\u308A\u3001\u6D77\u5916\u30FB\u8D8A\u5883\u30FB\u5148\u7AEF\u5C02\u9580\u5206\u91CE\u3067\u72EC\u81EA\u306E\u30DD\u30B8\u30B7\u30E7\u30F3\u3092\u78BA\u7ACB\u3059\u308B\u307B\u3069\u5927\u304D\u304F\u8A55\u4FA1\u3055\u308C\u308B\u914D\u7F6E\u3067\u3059\u3002",
        ko: "\uACBD\uC9C1\uB41C \uC5F0\uACF5\uC11C\uC5F4\uBCF4\uB2E4 \uAE00\uB85C\uBC8C\xB7\uC735\uD569\xB7\uC804\uBB38 \uC790\uBB38 \uC601\uC5ED\uC5D0\uC11C \uB3C5\uC790\uC801\uC778 \uC785\uC9C0\uB97C \uB9CC\uB4E4 \uB54C \uBCF4\uC0C1\uC774 \uD06C\uAC8C \uC5F4\uB9AC\uB294 \uAD6C\uC870\uC608\uC694.",
        zh: "\u4F60\u7684\u5420\u9640\u76E4\u7279\u5225\u5229\u65BC\u8DE8\u754C\u3001\u51FA\u6D77\u3001\u79D1\u6280\u9867\u554F\u6216\u5C08\u696D\u6B0A\u5A01\u5B9A\u4F4D\uFF0C\u4E0D\u9069\u5408\u56F0\u5728\u7D14\u8AD6\u8CC7\u6392\u8F29\u7684\u74B0\u5883\u88E1\u3002"
      }),
      actionSteps: [
        pickL(locale, {
          en: "Build cross-border or niche specialist leverage aligned with Rahu.",
          ja: "\u30E9\u30FC\u30D5\u306E\u4F38\u3073\u3057\u308D\u3092\u6D3B\u304B\u305B\u308B\u5C02\u9580\u9818\u57DF\u3084\u30AF\u30ED\u30B9\u30DC\u30FC\u30C0\u30FC\u6848\u4EF6\u3078\u8EF8\u8DB3\u3092\u7F6E\u304D\u307E\u3057\u3087\u3046\u3002",
          ko: "\uB77C\uD6C4\uC758 \uD655\uC7A5\uB825\uC744 \uC0B4\uB9B4 \uC218 \uC788\uB294 \uACE0\uBD80\uAC00 \uC804\uBB38 \uBD84\uC57C\uB098 \uAE00\uB85C\uBC8C \uBB34\uB300\uC5D0 \uC9D1\uC911\uD574 \uBCF4\uC138\uC694.",
          zh: "\u9396\u5B9A\u9AD8\u9580\u6ABB\u5C08\u696D\u6216\u8DE8\u5883\u9818\u57DF\u653E\u5927\u7F85\u777A\u7D05\u5229\u3002"
        }),
        pickL(locale, {
          en: `Prepare early for the ${nextDasha?.startYear} ${nextDasha?.lord} Mahadasha shift.`,
          ja: `${nextDasha?.startYear}\u5E74\u304B\u3089\u59CB\u307E\u308B\u300C${nextDasha?.lordLabel}\u300D\u306B\u5411\u3051\u30661\u301C2\u5E74\u524D\u304B\u3089\u6E96\u5099\u3092\u59CB\u3081\u307E\u3057\u3087\u3046\u3002`,
          ko: `${nextDasha?.startYear}\uB144\uC5D0 \uC2DC\uC791\uB418\uB294 '${nextDasha?.lordLabel}' \uC804\uD658\uC5D0 \uB9DE\uCDB0 1\u20132\uB144 \uC804\uBD80\uD130 \uC900\uBE44\uD574 \uB450\uC138\uC694.`,
          zh: `\u63D0\u524D 1\u20132 \u5E74\u70BA ${nextDasha?.startYear} \u5E74\u300C${nextDasha?.lordLabel}\u300D\u63DB\u8ECC\u9810\u5099\u7C4C\u78BC\u3002`
        })
      ]
    },
    {
      id: "dashaTiming",
      label: pickL(locale, {
        en: "Vimshottari Dasha Timing",
        ja: "120\u5E74 \u30F4\u30A3\u30E0\u30B7\u30E7\u30C3\u30BF\u30EA\u5927\u904B\u30EA\u30BA\u30E0",
        ko: "120\uB144 \uBE54\uC1FC\uD0C0\uB9AC \uB300\uC6B4 \uC804\uD658 \uB9AC\uB4EC",
        zh: "120 \u5E74\u5927\u904B\u63DB\u64CB\u7BC0\u594F"
      }),
      freePreview: false,
      score: 75,
      tierLabel: pickL(locale, { en: "Clear Arc", ja: "\u7BC0\u76EE\u304C\u660E\u78BA", ko: "\uD750\uB984 \uC120\uBA85", zh: "\u7BC0\u594F\u6E05\u6670" }),
      curiosityHook: pickL(locale, {
        en: `Switching from ${currentDasha?.lord} to ${nextDasha?.lord} (${nextDasha?.startYear}) rewrites your priorities \u2014 unlock exact decade strategy.`,
        ja: `\u300C${currentDasha?.lordLabel}\u300D\u304B\u3089\u300C${nextDasha?.lordLabel}\uFF08${nextDasha?.startYear}\u5E74\u301C\uFF09\u300D\u3078\u306E\u5207\u308A\u66FF\u3048\u3067\u4EBA\u751F\u306E\u4E3B\u8EF8\u304C\u5909\u308F\u308A\u307E\u3059\u300210\u5E74\u6226\u7565\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `'${currentDasha?.lordLabel}'\uC5D0\uC11C '${nextDasha?.lordLabel}(${nextDasha?.startYear}\uB144~)'\uB85C \uB118\uC5B4\uAC08 \uB54C \uC0B6\uC758 \uC911\uC2EC\uCD95\uC774 \uBC14\uB00C\uC5B4\uC694. \uC0C1\uC138 \uC804\uB7B5\uC744 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `\u5F9E\u300C${currentDasha?.lordLabel}\u300D\u5207\u63DB\u5230\u300C${nextDasha?.lordLabel}\uFF08${nextDasha?.startYear}\uFF09\u300D\u5C07\u5FB9\u5E95\u6539\u5BEB\u4EBA\u751F\u91CD\u5FC3\u2014\u2014\u89E3\u9396\u770B\u5B8C\u6574\u63DB\u64CB\u653B\u7565`
      }),
      unlockedDetail: pickL(locale, {
        en: `Currently ${currentDasha?.lord} (${currentDasha?.startYear}\u2013${currentDasha?.endYear}): ${currentDasha?.summary}. Next: ${nextDasha?.lord} (${nextDasha?.startYear}\u2013${nextDasha?.endYear}): ${nextDasha?.summary}.`,
        ja: `\u73FE\u5728\u306E\u300C${currentDasha?.lordLabel}\u300D\u306F\u300C${currentDasha?.summary}\u300D\u304C\u30C6\u30FC\u30DE\u3067\u3059\u3002${nextDasha?.startYear}\u5E74\u304B\u3089\u306E\u300C${nextDasha?.lordLabel}\u300D\u3067\u306F\u300C${nextDasha?.summary}\u300D\u3078\u91CD\u5FC3\u304C\u79FB\u308A\u307E\u3059\u3002`,
        ko: `\uD604\uC7AC '${currentDasha?.lordLabel}'\uC758 \uD575\uC2EC\uC740 '${currentDasha?.summary}'\uC774\uBA70, ${nextDasha?.startYear}\uB144 '${nextDasha?.lordLabel}'\uBD80\uD130\uB294 '${nextDasha?.summary}' \uCABD\uC73C\uB85C \uC911\uC2EC\uC774 \uC774\uB3D9\uD574\uC694.`,
        zh: `\u7576\u524D\u300C${currentDasha?.lordLabel}\u300D\u4E3B\u8EF8\u70BA\u300C${currentDasha?.summary}\u300D\uFF1B${nextDasha?.startYear} \u8D77\u8F49\u5165\u300C${nextDasha?.lordLabel}\u300D\uFF0C\u91CD\u5FC3\u8F49\u5411\u300C${nextDasha?.summary}\u300D\u3002`
      }),
      actionSteps: [
        pickL(locale, {
          en: "Harvest current Dasha strengths before the handover year.",
          ja: "\u73FE\u5728\u306E\u30C0\u30B7\u30E3\u30FC\u7D42\u76E4\u307E\u3067\u306B\u65E2\u5B58\u306E\u5B9F\u7E3E\u3092\u5F62\u306B\u3057\u3066\u78BA\u5B9F\u5316\u3057\u3066\u304A\u304D\u307E\u3057\u3087\u3046\u3002",
          ko: "\uD604\uC7AC \uB2E4\uC0E4\uAC00 \uB9C8\uBB34\uB9AC\uB418\uAE30 \uC804\uC5D0 \uAE30\uC874 \uC131\uACFC\uB97C \uD655\uC2E4\uD788 \uB9E4\uB4ED\uC9D3\uACE0 \uC790\uC0B0\uC73C\uB85C \uB0A8\uAE30\uC138\uC694.",
          zh: "\u5728\u7576\u524D\u5927\u904B\u5C3E\u8072\u628A\u65E2\u6709\u6210\u679C\u5236\u5EA6\u5316\u3001\u843D\u888B\u70BA\u5B89\u3002"
        }),
        pickL(locale, {
          en: "Start learning core skills of your incoming Dasha lord 18 months early.",
          ja: "\u6B21\u306E\u30C0\u30B7\u30E3\u30FC\u652F\u914D\u661F\u304C\u6C42\u3081\u308B\u30B9\u30AD\u30EB\u3068\u4EBA\u8108\u309218\u30F6\u6708\u524D\u304B\u3089\u80B2\u3066\u3066\u304A\u304F\u3068\u79FB\u884C\u304C\u6ED1\u3089\u304B\u3067\u3059\u3002",
          ko: "\uB2E4\uC74C \uB2E4\uC0E4 \uD589\uC131\uC774 \uC694\uAD6C\uD558\uB294 \uC5ED\uB7C9\uACFC \uC778\uB9E5\uC744 18\uAC1C\uC6D4 \uC804\uBD80\uD130 \uBBF8\uB9AC \uC900\uBE44\uD558\uBA74 \uC804\uD658\uC774 \uB9E4\uB044\uB7EC\uC6CC\uC694.",
          zh: "\u63D0\u524D 18 \u500B\u6708\u4F48\u5C40\u4E0B\u4E00\u6B65\u5927\u904B\u4E3B\u661F\u5C0D\u61C9\u7684\u65B0\u6280\u80FD\u8207\u5708\u5C64\u3002"
        })
      ]
    }
  ];
  const buildDiv = (code, signFn, focusNote) => {
    const divLagnaIdx = signFn(sidAsc);
    const meta = RASHIS[divLagnaIdx];
    return {
      code,
      lagnaIndex: divLagnaIdx,
      lagnaSign: meta.en,
      lagnaLabel: pickL(locale, meta.label),
      focusNote,
      placements: rawBodies.map((b) => {
        const rIdx = signFn(b.lon);
        return {
          graha: b.graha,
          rashiIndex: rIdx,
          house: (rIdx - divLagnaIdx + 12) % 12 + 1
        };
      })
    };
  };
  const divisionalCharts = {
    d1: buildDiv(
      "D-1",
      (lon) => Math.floor(lon / 30) % 12,
      pickL(locale, {
        en: "D-1 Rashi Chart: Your primary physical, personality, and overall life blueprint.",
        ja: "D-1 \u30E9\u30FC\u30B7\uFF08\u51FA\u751F\u56F3\uFF09\uFF1A\u6C17\u8CEA\u30FB\u4F53\u8CEA\u30FB\u4EBA\u751F\u5168\u4F53\u306E\u571F\u53F0\u3068\u306A\u308B\u57FA\u672C\u30C1\u30E3\u30FC\u30C8\u3067\u3059\u3002",
        ko: "D-1 \uB77C\uC2DC (\uBCF8\uBA85 \uCC28\uD2B8): \uD0C0\uACE0\uB09C \uAE30\uC9C8, \uCCB4\uB825, \uC778\uC0DD \uC804\uBC18\uC758 \uAE30\uBCF8 \uC124\uACC4\uB3C4\uB97C \uBCF4\uC5EC\uC918\uC694.",
        zh: "D-1 \u672C\u547D\u76E4\uFF08Rashi\uFF09\uFF1A\u4E3B\u770B\u4E00\u751F\u5B8F\u89C0\u683C\u5C40\u3001\u5148\u5929\u9AD4\u683C\u8207\u6574\u9AD4\u904B\u52E2\u5E95\u5EA7\u3002"
      })
    ),
    d9: buildDiv(
      "D-9",
      navamsaSignIndex,
      pickL(locale, {
        en: "D-9 Navamsa Chart: Classical marriage, soulmate karma, and post-35 inner strength.",
        ja: "D-9 \u30CA\u30F4\u30A1\u30E0\u30B7\u30E3\uFF08\u5206\u5272\u56F3\uFF09\uFF1A\u7D50\u5A5A\u751F\u6D3B\u306E\u8CEA\u30FB\u30D1\u30FC\u30C8\u30CA\u30FC\u306E\u8CC7\u8CEA\u30FB35\u6B73\u4EE5\u964D\u306E\u771F\u306E\u5B9F\u529B\u3092\u6620\u3057\u307E\u3059\u3002",
        ko: "D-9 \uB098\uBC24\uC0E4 (\uACB0\uD63C \uBD84\uD310): \uACB0\uD63C \uC0DD\uD65C\uC758 \uAE4A\uC774, \uBC30\uC6B0\uC790 \uC131\uD5A5, 35\uC138 \uC774\uD6C4\uC758 \uC9C4\uC9DC \uC800\uB825\uC744 \uC77D\uB294 \uD575\uC2EC \uBD84\uD310\uC774\uC5D0\uC694.",
        zh: "D-9 \u5A5A\u59FB\u5206\u76E4\uFF08Navamsa\uFF09\uFF1A\u5370\u5EA6\u5360\u661F\u6838\u5FC3\u526F\u76E4\uFF0C\u5C08\u770B\u6B63\u7DE3\u5A5A\u59FB\u8CEA\u91CF\u3001\u4F34\u4FB6\u7279\u8CEA\u8207 35 \u6B72\u5F8C\u771F\u5BE6\u5E95\u6C23\u3002"
      })
    ),
    d10: buildDiv(
      "D-10",
      dasamsaSignIndex,
      pickL(locale, {
        en: "D-10 Dasamsa Chart: Career ascent, public authority, and professional recognition.",
        ja: "D-10 \u30C0\u30B7\u30E3\u30E0\u30B7\u30E3\uFF08\u4ED5\u4E8B\u5206\u5272\u56F3\uFF09\uFF1A\u30AD\u30E3\u30EA\u30A2\u306E\u5230\u9054\u70B9\u30FB\u793E\u4F1A\u7684\u8A55\u4FA1\u30FB\u72EC\u7ACB\u3084\u6607\u9032\u306E\u53EF\u80FD\u6027\u3092\u8AAD\u307F\u89E3\u304D\u307E\u3059\u3002",
        ko: "D-10 \uB2E4\uC0F4\uC0E4 (\uC9C1\uC5C5 \uBD84\uD310): \uCEE4\uB9AC\uC5B4 \uC131\uC7A5 \uD55C\uACC4, \uC0AC\uD68C\uC801 \uBA85\uC131, \uC2B9\uC9C4\uACFC \uCC3D\uC5C5 \uD750\uB984\uC744 \uC815\uBC00\uD558\uAC8C \uC0B4\uD3B4\uBD10\uC694.",
        zh: "D-10 \u4E8B\u696D\u5206\u76E4\uFF08Dasamsa\uFF09\uFF1A\u5C08\u770B\u8077\u5834\u6649\u5347\u5929\u82B1\u677F\u3001\u793E\u6703\u5730\u4F4D\u3001\u6B0A\u529B\u8207\u7368\u7ACB\u5275\u696D\u6210\u6557\u3002"
      })
    )
  };
  return {
    engineVersion: "solis-vedic-2.0.0 (astronomy-engine Sidereal Lahiri + D-1/D-9/D-10 + 27 Nakshatras + Vimshottari)",
    ayanamsaDeg: Math.round(ayanamsa * 100) / 100,
    lagnaSign: lagnaMeta.en,
    lagnaLabel,
    lagnaDegree: Math.round(sidAsc % 30 * 100) / 100,
    moonNakshatra: moonNkLabel,
    moonPada: moonNkInfo.pada,
    moonNakshatraLord: moonNk.lord,
    manglikStatus,
    isManglik,
    grahas,
    divisionalCharts,
    yogas,
    dashas,
    currentDasha,
    nextDasha,
    traitCards,
    karmicAxisHook,
    karmicAxisUnlocked,
    domainScores
  };
}

// ../../src/lib/engines/sukuyo.ts
import { Solar as Solar2 } from "lunar-typescript";
var SUKUYO_GROUP_MAP = {
  \u548C\u5584\u5BBF: { en: "Harmonious", ja: "\u548C\u5584\u5BBF", ko: "\uD654\uC120\uC219(\u548C\u5584\u5BBF)", zh: "\u548C\u5584\u5BBF" },
  \u5B89\u91CD\u5BBF: { en: "Grounded", ja: "\u5B89\u91CD\u5BBF", ko: "\uC548\uC911\uC219(\u5B89\u91CD\u5BBF)", zh: "\u5B89\u91CD\u5BBF" },
  \u6BD2\u5BB3\u5BBF: { en: "Intense", ja: "\u6BD2\u5BB3\u5BBF", ko: "\uB3C5\uD574\uC219(\u6BD2\u5BB3\u5BBF)", zh: "\u6BD2\u5BB3\u5BBF" },
  \u8EFD\u8E81\u5BBF: { en: "Agile", ja: "\u8EFD\u8E81\u5BBF", ko: "\uACBD\uC870\uC219(\u8EFD\u8E81\u5BBF)", zh: "\u8EFD\u8E81\u5BBF" },
  \u6025\u901F\u5BBF: { en: "Swift", ja: "\u6025\u901F\u5BBF", ko: "\uAE09\uC18D\uC219(\u6025\u901F\u5BBF)", zh: "\u6025\u901F\u5BBF" },
  \u731B\u60AA\u5BBF: { en: "Bold", ja: "\u731B\u60AA\u5BBF", ko: "\uB9F9\uC545\uC219(\u731B\u60AA\u5BBF)", zh: "\u731B\u60AA\u5BBF" },
  \u525B\u67D4\u5BBF: { en: "Resilient", ja: "\u525B\u67D4\u5BBF", ko: "\uAC15\uC720\uC219(\u525B\u67D4\u5BBF)", zh: "\u525B\u67D4\u5BBF" }
};
var SUKUYO_EL_MAP = {
  \u706B: { en: "Fire", ja: "\u706B", ko: "\uD654(\u706B)", zh: "\u706B" },
  \u571F: { en: "Earth", ja: "\u571F", ko: "\uD1A0(\u571F)", zh: "\u571F" },
  \u6728: { en: "Wood", ja: "\u6728", ko: "\uBAA9(\u6728)", zh: "\u6728" },
  \u6C34: { en: "Water", ja: "\u6C34", ko: "\uC218(\u6C34)", zh: "\u6C34" },
  \u91D1: { en: "Metal", ja: "\u91D1", ko: "\uAE08(\u91D1)", zh: "\u91D1" },
  \u65E5: { en: "Sun", ja: "\u65E5", ko: "\uC77C(\u65E5)", zh: "\u65E5" },
  \u6708: { en: "Moon", ja: "\u6708", ko: "\uC6D4(\u6708)", zh: "\u6708" }
};
var MANSIONS_27 = [
  { index: 0, name: "\u6634\u5BBF", nameKo: "\uBB18\uC218(\u6634\u5BBF)", romaji: "B\u014D-shuku", group: "\u548C\u5584\u5BBF", element: "\u706B", keywordsZh: "\u8CB4\u6C23\u5BE9\u7F8E\u3001\u540D\u8072\u4FE1\u7528\u3001\u9AD8\u96C5\u5805\u5B88", keywordsJa: "\u54C1\u683C\u30FB\u7F8E\u7684\u30BB\u30F3\u30B9\u30FB\u540D\u8A89\u904B", keywordsKo: "\uD488\uACA9, \uC2EC\uBBF8\uC548, \uBA85\uC608\uC640 \uC2E0\uB8B0", keywordsEn: "Refined poise, aesthetic taste, credibility", careerZh: "\u54C1\u724C\u7CBE\u54C1\u3001\u85DD\u8853\u7F8E\u5B78\u3001\u6559\u80B2\u9867\u554F\u8207\u9AD8\u7AEF\u516C\u95DC", careerJa: "\u30E9\u30B0\u30B8\u30E5\u30A2\u30EA\u30FC\u30D6\u30E9\u30F3\u30C9\u3001\u7F8E\u8853\u30FB\u30C7\u30B6\u30A4\u30F3\u3001\u6559\u80B2\u9867\u554F\u3001\u5E83\u5831", careerKo: "\uBE0C\uB79C\uB4DC\xB7\uBA85\uD488, \uC608\uC220\xB7\uBBF8\uD559, \uAD50\uC721 \uC790\uBB38, \uD558\uC774\uC5D4\uB4DC \uD64D\uBCF4", careerEn: "Luxury branding, aesthetics, advisory & publishing", loveZh: "\u91CD\u7CBE\u795E\u54C1\u683C\u8207\u9AD4\u9762\uFF0C\u6B23\u8CDE\u6709\u6559\u990A\u4E14\u7A69\u91CD\u7684\u4F34\u4FB6", loveJa: "\u77E5\u6027\u3068\u54C1\u683C\u3092\u91CD\u3093\u3058\u3001\u793C\u5100\u6B63\u3057\u304F\u843D\u3061\u7740\u3044\u305F\u30D1\u30FC\u30C8\u30CA\u30FC\u306B\u60F9\u304B\u308C\u307E\u3059", loveKo: "\uC815\uC2E0\uC801 \uD488\uACA9\uACFC \uC608\uC758\uB97C \uC911\uC2DC\uD558\uBA70 \uAD50\uC591 \uC788\uACE0 \uCC28\uBD84\uD55C \uD30C\uD2B8\uB108\uC5D0\uAC8C \uB04C\uB824\uC694", loveEn: "Values elegance, intellect, and respectful devotion" },
  { index: 1, name: "\u7562\u5BBF", nameKo: "\uD544\uC218(\u7562\u5BBF)", romaji: "Hitsu-shuku", group: "\u5B89\u91CD\u5BBF", element: "\u571F", keywordsZh: "\u7A69\u5065\u84C4\u529B\u3001\u5927\u5668\u665A\u6210\u3001\u539A\u5BE6\u5B88\u8CA1", keywordsJa: "\u5805\u5B9F\u30FB\u5927\u5668\u6669\u6210\u30FB\u8CA1\u904B\u84C4\u7A4D", keywordsKo: "\uACAC\uC2E4\uD55C \uC9C0\uAD6C\uB825, \uB300\uAE30\uB9CC\uC131, \uD0C4\uD0C4\uD55C \uC7AC\uBB3C \uCD95\uC801", keywordsEn: "Grounded persistence, late-blooming wealth", careerZh: "\u91D1\u878D\u8CC7\u7522\u3001\u4E0D\u52D5\u7522\u3001\u5C08\u696D\u7814\u7A76\u8207\u9577\u671F\u4F01\u696D\u7D93\u71DF", careerJa: "\u91D1\u878D\u8CC7\u7523\u3001\u4E0D\u52D5\u7523\u3001\u5C02\u9580\u7814\u7A76\u3001\u5805\u5B9F\u306A\u9577\u671F\u7D4C\u55B6", careerKo: "\uAE08\uC735 \uC790\uC0B0, \uBD80\uB3D9\uC0B0, \uC804\uBB38 \uC5F0\uAD6C, \uC7A5\uAE30 \uAE30\uC5C5 \uACBD\uC601", careerEn: "Finance, real assets, research & enduring leadership", loveZh: "\u6162\u71B1\u4F46\u6975\u5EA6\u5C08\u4E00\uFF0C\u4E00\u65E6\u8A8D\u5B9A\u4FBF\u662F\u9577\u8DD1\u578B\u4F34\u4FB6", loveJa: "\u614E\u91CD\u3067\u3059\u304C\u4E00\u9014\u3067\u3001\u5FC3\u3092\u958B\u3044\u305F\u76F8\u624B\u3068\u306F\u9577\u3044\u5E74\u6708\u3092\u5171\u306B\u6B69\u3081\u307E\u3059", loveKo: "\uCC9C\uCC9C\uD788 \uB9C8\uC74C\uC744 \uC5F4\uC9C0\uB9CC \uD55C \uBC88 \uC815\uD558\uBA74 \uB05D\uAE4C\uC9C0 \uAC00\uB294 \uC7A5\uAE30 \uC5F0\uC560 \uD0C0\uC785\uC774\uC5D0\uC694", loveEn: "Slow-burn loyalty built for lasting partnership" },
  { index: 2, name: "\u89DC\u5BBF", nameKo: "\uC790\uC218(\u89DC\u5BBF)", romaji: "Shi-shuku", group: "\u548C\u5584\u5BBF", element: "\u6728", keywordsZh: "\u654F\u92B3\u53E3\u624D\u3001\u77E5\u8B58\u8B8A\u73FE\u3001\u7406\u6027\u5BE9\u614E", keywordsJa: "\u77E5\u6027\u30FB\u5F01\u624D\u30FB\u614E\u91CD\u306A\u6226\u7565\u5BB6", keywordsKo: "\uBA85\uC11D\uD55C \uC5B8\uBCC0, \uC9C0\uC2DD \uC0AC\uC5C5\uD654, \uC774\uC131\uC801 \uC804\uB7B5", keywordsEn: "Articulate intellect, strategic persuasion", careerZh: "\u9867\u554F\u3001\u6CD5\u52D9\u3001\u5167\u5BB9\u5A92\u9AD4\u3001\u7B56\u7565\u898F\u5283\u8207\u77E5\u8B58\u7522\u54C1", careerJa: "\u30B3\u30F3\u30B5\u30EB\u30C6\u30A3\u30F3\u30B0\u3001\u6CD5\u52D9\u3001\u30E1\u30C7\u30A3\u30A2\u3001\u6226\u7565\u4F01\u753B\u3001\u77E5\u8B58\u30B5\u30FC\u30D3\u30B9", careerKo: "\uCEE8\uC124\uD305, \uBC95\uBB34, \uCF58\uD150\uCE20 \uBBF8\uB514\uC5B4, \uC804\uB7B5 \uAE30\uD68D, \uC9C0\uC2DD \uC0C1\uD488", careerEn: "Consulting, law, media & knowledge commerce", loveZh: "\u91CD\u8996\u667A\u6027\u5C0D\u8A71\u8207\u900F\u660E\u6E9D\u901A\uFF0C\u6392\u65A5\u60C5\u7DD2\u52D2\u7D22", loveJa: "\u77E5\u7684\u306A\u5BFE\u8A71\u3068\u7387\u76F4\u306A\u30B3\u30DF\u30E5\u30CB\u30B1\u30FC\u30B7\u30E7\u30F3\u3092\u597D\u307F\u3001\u611F\u60C5\u7684\u306A\u99C6\u3051\u5F15\u304D\u3092\u5ACC\u3044\u307E\u3059", loveKo: "\uC9C0\uC801\uC778 \uB300\uD654\uC640 \uC194\uC9C1\uD55C \uC18C\uD1B5\uC744 \uC911\uC2DC\uD558\uBA70 \uAC10\uC815\uC801 \uBC00\uB2F9\uC744 \uC2EB\uC5B4\uD574\uC694", loveEn: "Needs intellectual parity and candid conversation" },
  { index: 3, name: "\u53C2\u5BBF", nameKo: "\uC0BC\uC218(\u53C2\u5BBF)", romaji: "Shin-shuku", group: "\u6BD2\u5BB3\u5BBF", element: "\u6C34", keywordsZh: "\u53CD\u9AA8\u5275\u65B0\u3001\u7834\u5C40\u81BD\u8B58\u3001\u6562\u70BA\u4EBA\u5148", keywordsJa: "\u9769\u65B0\u7684\u30FB\u5927\u80C6\u306A\u7A81\u7834\u529B\u30FB\u72EC\u81EA\u8DEF\u7DDA", keywordsKo: "\uD601\uC2E0\uC801 \uAE30\uC9C8, \uACFC\uAC10\uD55C \uB3CC\uD30C\uB825, \uB3C5\uC790 \uB178\uC120", keywordsEn: "Bold disruptor, fearless originality", careerZh: "\u65B0\u5275\u79D1\u6280\u3001\u7522\u54C1\u5275\u65B0\u3001\u8DE8\u754C\u8B8A\u9769\u8207\u7368\u7ACB\u4E8B\u696D", careerJa: "\u30B9\u30BF\u30FC\u30C8\u30A2\u30C3\u30D7\u3001\u30D7\u30ED\u30C0\u30AF\u30C8\u9769\u65B0\u3001\u65B0\u898F\u958B\u62D3\u3001\u72EC\u7ACB\u8D77\u696D", careerKo: "\uC2A4\uD0C0\uD2B8\uC5C5, \uC81C\uD488 \uD601\uC2E0, \uBD84\uC57C \uACBD\uACC4\uB97C \uB118\uB294 \uB3C5\uB9BD \uC0AC\uC5C5", careerEn: "Startups, disruptive product design & solo ventures", loveZh: "\u611B\u618E\u5206\u660E\u3001\u8A0E\u53AD\u7121\u804A\u5957\u8DEF\uFF0C\u9700\u8981\u80FD\u63A5\u4F4F\u4F60\u92D2\u8292\u7684\u5C0D\u8C61", loveJa: "\u597D\u304D\u5ACC\u3044\u304C\u660E\u5FEB\u3067\u3001\u9000\u5C48\u306A\u5F62\u5F0F\u3092\u5ACC\u3044\u307E\u3059\u3002\u5BFE\u7B49\u306B\u6E21\u308A\u5408\u3048\u308B\u76F8\u624B\u3068\u8F1D\u304D\u307E\u3059", loveKo: "\uD638\uBD88\uD638\uAC00 \uBD84\uBA85\uD558\uACE0 \uC9C0\uB8E8\uD55C \uD2C0\uC744 \uC2EB\uC5B4\uD574 \uB0B4 \uAC1C\uC131\uC744 \uBC1B\uC544 \uC8FC\uB294 \uB300\uB4F1\uD55C \uC0C1\uB300\uC640 \uC798 \uB9DE\uC544\uC694", loveEn: "Passionate and direct; thrives with confident equals" },
  { index: 4, name: "\u4E95\u5BBF", nameKo: "\uC815\uC218(\u4E95\u5BBF)", romaji: "Sei-shuku", group: "\u8EFD\u8E81\u5BBF", element: "\u6728", keywordsZh: "\u7CBE\u5BC6\u908F\u8F2F\u3001\u591A\u5DE5\u6548\u7387\u3001\u9AD8\u6A19\u6E96\u57F7\u884C", keywordsJa: "\u8AD6\u7406\u7684\u30FB\u5B9F\u52D9\u80FD\u529B\u30FB\u7DFB\u5BC6\u306A\u5206\u6790", keywordsKo: "\uC815\uBC00\uD55C \uB17C\uB9AC, \uBA40\uD2F0 \uC2E4\uD589\uB825, \uB192\uC740 \uC644\uC131\uB3C4", keywordsEn: "Analytical precision, high execution discipline", careerZh: "\u5DE5\u7A0B\u7814\u767C\u3001\u6578\u64DA\u7B56\u7565\u3001\u8CA1\u52D9\u63A7\u7BA1\u8207\u7CFB\u7D71\u71DF\u904B", careerJa: "\u30A8\u30F3\u30B8\u30CB\u30A2\u30EA\u30F3\u30B0\u3001\u30C7\u30FC\u30BF\u6226\u7565\u3001\u8CA1\u52D9\u7BA1\u7406\u3001\u30B7\u30B9\u30C6\u30E0\u904B\u55B6", careerKo: "\uC5D4\uC9C0\uB2C8\uC5B4\uB9C1, \uB370\uC774\uD130 \uC804\uB7B5, \uC7AC\uBB34 \uAD00\uB9AC, \uC2DC\uC2A4\uD15C \uC6B4\uC601", careerEn: "Engineering, data analytics, finance & systems", loveZh: "\u5916\u51B7\u5167\u7D30\u3001\u4EE5\u5BE6\u969B\u884C\u52D5\u8868\u9054\u611B\uFF0C\u5FCC\u6D6E\u8A87\u4E0D\u5BE6", loveJa: "\u63A7\u3048\u3081\u306A\u304C\u3089\u8AA0\u5B9F\u3067\u3001\u7518\u3044\u8A00\u8449\u3088\u308A\u5177\u4F53\u7684\u306A\u884C\u52D5\u3067\u611B\u60C5\u3092\u793A\u3057\u307E\u3059", loveKo: "\uAC89\uC740 \uB2F4\uBC31\uD558\uC9C0\uB9CC \uC18D\uC774 \uC138\uC2EC\uD574 \uD654\uB824\uD55C \uB9D0\uBCF4\uB2E4 \uAFB8\uC900\uD55C \uD589\uB3D9\uC73C\uB85C \uC560\uC815\uC744 \uBCF4\uC5EC\uC694", loveEn: "Shows love through reliability rather than grand speeches" },
  { index: 5, name: "\u9B3C\u5BBF", nameKo: "\uADC0\uC218(\u9B3C\u5BBF)", romaji: "Ki-shuku", group: "\u6025\u901F\u5BBF", element: "\u91D1", keywordsZh: "\u9748\u611F\u5947\u624D\u3001\u81EA\u7531\u9748\u9B42\u3001\u76F4\u89BA\u9A5A\u4EBA", keywordsJa: "\u76F4\u611F\u529B\u30FB\u81EA\u7531\u4EBA\u30FB\u72EC\u7279\u306E\u30AB\u30EA\u30B9\u30DE", keywordsKo: "\uC601\uAC10\uACFC \uC9C1\uAD00, \uC790\uC720\uB85C\uC6B4 \uC601\uD63C, \uB3C5\uBCF4\uC801 \uB9E4\uB825", keywordsEn: "Visionary intuition, free-spirited charisma", careerZh: "\u5275\u610F\u8A2D\u8A08\u3001\u85DD\u8853\u7B56\u5C55\u3001\u5FC3\u7406\u9867\u554F\u3001\u65C5\u904A\u8207\u8DE8\u570B\u81EA\u7531\u696D", careerJa: "\u30AF\u30EA\u30A8\u30A4\u30C6\u30A3\u30D6\u3001\u30A2\u30FC\u30C8\u3001\u30AB\u30A6\u30F3\u30BB\u30EA\u30F3\u30B0\u3001\u65C5\u884C\u30FB\u72EC\u7ACB\u30EF\u30FC\u30AF", careerKo: "\uD06C\uB9AC\uC5D0\uC774\uD2F0\uBE0C \uB514\uC790\uC778, \uC608\uC220 \uAE30\uD68D, \uC2EC\uB9AC\xB7\uC790\uBB38, \uAE00\uB85C\uBC8C \uD504\uB9AC\uB79C\uC11C", careerEn: "Creative direction, advisory, travel & independent craft", loveZh: "\u6E34\u671B\u9748\u9B42\u5171\u9CF4\u8207\u7A7A\u9593\u81EA\u7531\uFF0C\u4E0D\u9069\u5408\u9AD8\u63A7\u7BA1\u95DC\u4FC2", loveJa: "\u6DF1\u3044\u611F\u6027\u306E\u5171\u9CF4\u3068\u81EA\u7531\u306A\u4F59\u767D\u3092\u5927\u5207\u306B\u3057\u3001\u5F37\u3044\u675F\u7E1B\u3068\u306F\u76F8\u5BB9\u308C\u307E\u305B\u3093", loveKo: "\uAE4A\uC740 \uC815\uC11C\uC801 \uACF5\uBA85\uACFC \uC790\uC720\uB85C\uC6B4 \uC5EC\uBC31\uC744 \uC911\uC2DC\uD574 \uC9C0\uB098\uCE5C \uD1B5\uC81C\uB294 \uBC84\uAC70\uC6CC\uD574\uC694", loveEn: "Requires soul resonance and generous autonomy" },
  { index: 6, name: "\u67F3\u5BBF", nameKo: "\uC720\uC218(\u67F3\u5BBF)", romaji: "Ry\u016B-shuku", group: "\u6BD2\u5BB3\u5BBF", element: "\u571F", keywordsZh: "\u6975\u81F4\u5C08\u6CE8\u3001\u6D1E\u5BDF\u4EBA\u5FC3\u3001\u5F37\u70C8\u9B45\u529B", keywordsJa: "\u60C5\u71B1\u30FB\u92ED\u3044\u6D1E\u5BDF\u30FB\u5727\u5012\u7684\u96C6\u4E2D\u529B", keywordsKo: "\uC555\uB3C4\uC801 \uBAB0\uC785\uB825, \uC0AC\uB78C \uB9C8\uC74C\uC744 \uC77D\uB294 \uD1B5\uCC30, \uAC15\uD55C \uB9E4\uB825", keywordsEn: "Magnetic intensity, laser focus, deep perception", careerZh: "\u6295\u8CC7\u8AC7\u5224\u3001\u9AD8\u5BA2\u55AE\u9867\u554F\u3001\u91AB\u7642\u7F8E\u5B78\u8207\u54C1\u724C\u4E3B\u7406", careerJa: "\u6295\u8CC7\u30FB\u4EA4\u6E09\u3001\u9AD8\u5358\u4FA1\u30A2\u30C9\u30D0\u30A4\u30B6\u30EA\u30FC\u3001\u7F8E\u5BB9\u533B\u7642\u3001\u30D6\u30E9\u30F3\u30C9\u7D71\u62EC", careerKo: "\uD22C\uC790\xB7\uD611\uC0C1, \uACE0\uBD80\uAC00 \uC790\uBB38, \uBDF0\uD2F0\xB7\uBA54\uB514\uCEEC, \uBE0C\uB79C\uB4DC \uCD1D\uAD04", careerEn: "Investing, high-ticket advisory & brand leadership", loveZh: "\u6295\u5165\u6975\u6DF1\u4E14\u8B77\u77ED\uFF0C\u5B78\u6703\u653E\u4E0B\u904E\u5EA6\u8A66\u63A2\u5C31\u80FD\u6975\u751C", loveJa: "\u611B\u60C5\u6DF1\u304F\u8EAB\u5185\u3092\u5FB9\u5E95\u7684\u306B\u5B88\u308B\u30BF\u30A4\u30D7\u3002\u76F8\u624B\u3092\u8A66\u3059\u7656\u3092\u624B\u653E\u3059\u3068\u9A5A\u304F\u307B\u3069\u5B89\u5B9A\u3057\u307E\u3059", loveKo: "\uAE4A\uAC8C \uBAB0\uC785\uD558\uACE0 \uB0B4 \uC0AC\uB78C\uC744 \uB05D\uAE4C\uC9C0 \uCC59\uACA8\uC694. \uC0C1\uB300\uB97C \uB5A0\uBCF4\uB824\uB294 \uB9C8\uC74C\uB9CC \uB0B4\uB824\uB193\uC73C\uBA74 \uC544\uC8FC \uB530\uB73B\uD574\uC694", loveEn: "Deeply devoted; shines when trust replaces testing" },
  { index: 7, name: "\u661F\u5BBF", nameKo: "\uC131\uC218(\u661F\u5BBF)", romaji: "Sei-shuku (Hoshi)", group: "\u731B\u60AA\u5BBF", element: "\u706B", keywordsZh: "\u5B64\u50B2\u5BE6\u529B\u3001\u4E0D\u9760\u4EBA\u60C5\u3001\u9760\u4F5C\u54C1\u5C01\u795E", keywordsJa: "\u8077\u4EBA\u6C17\u8CEA\u30FB\u63FA\u308B\u304C\u306A\u3044\u4FE1\u5FF5\u30FB\u5B9F\u529B\u6D3E", keywordsKo: "\uC7A5\uC778 \uC815\uC2E0, \uD754\uB4E4\uB9AC\uC9C0 \uC54A\uB294 \uC2E0\uB150, \uC2E4\uB825\uD30C", keywordsEn: "Independent craft master, quiet conviction", careerZh: "\u6280\u8853\u5C08\u5BB6\u3001\u5EFA\u7BC9\u8A2D\u8A08\u3001\u7368\u7ACB\u5DE5\u4F5C\u5BA4\u8207\u6B0A\u5A01\u7814\u7A76", careerJa: "\u5C02\u9580\u6280\u8853\u8077\u3001\u5EFA\u7BC9\u30FB\u8A2D\u8A08\u3001\u72EC\u7ACB\u30B9\u30BF\u30B8\u30AA\u3001\u6A29\u5A01\u3042\u308B\u7814\u7A76\u5206\u91CE", careerKo: "\uC804\uBB38 \uAE30\uC220, \uAC74\uCD95\xB7\uC124\uACC4, \uB3C5\uB9BD \uC2A4\uD29C\uB514\uC624, \uAE4A\uC774 \uC788\uB294 \uC5F0\uAD6C", careerEn: "Specialist craft, architecture, independent mastery", loveZh: "\u5BE7\u7F3A\u52FF\u6FEB\u3001\u6A19\u6E96\u6975\u9AD8\uFF0C\u6B23\u8CDE\u540C\u6A23\u7368\u7ACB\u6709\u672C\u4E8B\u7684\u4EBA", loveJa: "\u59A5\u5354\u3057\u306A\u3044\u9AD8\u3044\u57FA\u6E96\u3092\u6301\u3061\u3001\u81EA\u7ACB\u3057\u3066\u82AF\u306E\u3042\u308B\u76F8\u624B\u306B\u6DF1\u3044\u656C\u610F\u3092\u62B1\u304D\u307E\u3059", loveKo: "\uD0C0\uD611\uD558\uC9C0 \uC54A\uB294 \uAE30\uC900\uC744 \uAC16\uACE0 \uC788\uC5B4 \uC2A4\uC2A4\uB85C \uB2E8\uB2E8\uD788 \uC11C \uC788\uB294 \uC0C1\uB300\uC5D0\uAC8C \uAE4A\uC774 \uB04C\uB824\uC694", loveEn: "Selective and loyal; respects self-sufficient partners" },
  { index: 8, name: "\u5F35\u5BBF", nameKo: "\uC7A5\uC218(\u5F35\u5BBF)", romaji: "Ch\u014D-shuku", group: "\u731B\u60AA\u5BBF", element: "\u706B", keywordsZh: "\u83EF\u9E97\u821E\u53F0\u3001\u5929\u751F\u4E3B\u89D2\u3001\u793E\u4EA4\u8CB4\u6C23", keywordsJa: "\u83EF\u3084\u304B\u3055\u30FB\u30EA\u30FC\u30C0\u30FC\u30B7\u30C3\u30D7\u30FB\u4EBA\u6C17\u904B", keywordsKo: "\uD654\uB824\uD55C \uBB34\uB300 \uAC10\uAC01, \uB9AC\uB354\uC2ED, \uB300\uC911\uC801 \uC778\uAE30", keywordsEn: "Natural spotlight, charismatic leadership", careerZh: "\u5A92\u9AD4\u6F14\u85DD\u3001\u9AD8\u968E\u7BA1\u7406\u3001\u54C1\u724C\u516C\u95DC\u8207\u5546\u696D\u62D3\u5C55", careerJa: "\u30E1\u30C7\u30A3\u30A2\u30FB\u30A8\u30F3\u30BF\u30E1\u3001\u7D4C\u55B6\u7BA1\u7406\u3001PR\u3001\u30D3\u30B8\u30CD\u30B9\u958B\u767A", careerKo: "\uBBF8\uB514\uC5B4\xB7\uC5D4\uD130, \uACBD\uC601 \uB9AC\uB354\uC2ED, \uBE0C\uB79C\uB4DC PR, \uBE44\uC988\uB2C8\uC2A4 \uD655\uC7A5", careerEn: "Media, executive leadership, PR & commercial growth", loveZh: "\u5927\u65B9\u6709\u9B45\u529B\uFF0C\u9700\u8981\u61C2\u6B23\u8CDE\u4E26\u7D66\u4E88\u771F\u8AA0\u80AF\u5B9A\u7684\u4F34\u4FB6", loveJa: "\u83EF\u3084\u304B\u3067\u6C17\u524D\u304C\u3088\u304F\u3001\u81EA\u5206\u306E\u826F\u3055\u3092\u7D20\u76F4\u306B\u8A8D\u3081\u3066\u304F\u308C\u308B\u30D1\u30FC\u30C8\u30CA\u30FC\u3068\u5E78\u798F\u3092\u7BC9\u304D\u307E\u3059", loveKo: "\uC2DC\uC6D0\uD558\uACE0 \uB9E4\uB825\uC774 \uB118\uCCD0\uC11C \uB098\uC758 \uC7A5\uC810\uC744 \uC9C4\uC2EC\uC73C\uB85C \uC778\uC815\uD574 \uC8FC\uB294 \uC0C1\uB300\uC640 \uAC00\uC7A5 \uD589\uBCF5\uD574\uC694", loveEn: "Generous and radiant; blooms with appreciative love" },
  { index: 9, name: "\u7FFC\u5BBF", nameKo: "\uC775\uC218(\u7FFC\u5BBF)", romaji: "Yoku-shuku", group: "\u5B89\u91CD\u5BBF", element: "\u706B", keywordsZh: "\u8DE8\u5883\u51FA\u6D77\u3001\u5B8C\u7F8E\u4E3B\u7FA9\u3001\u9577\u9060\u683C\u5C40", keywordsJa: "\u6D77\u5916\u904B\u30FB\u5B8C\u74A7\u4E3B\u7FA9\u30FB\u30B9\u30B1\u30FC\u30EB\u5FD7\u5411", keywordsKo: "\uAE00\uB85C\uBC8C \uC2DC\uC57C, \uC644\uBCBD\uC8FC\uC758, \uD070 \uC2A4\uCF00\uC77C", keywordsEn: "Global horizon, perfectionist excellence", careerZh: "\u51FA\u6D77\u696D\u52D9\u3001\u8DE8\u570B\u8CBF\u6613\u3001\u5927\u578B\u7CFB\u7D71\u8207\u570B\u969B\u54C1\u724C", careerJa: "\u30B0\u30ED\u30FC\u30D0\u30EB\u4E8B\u696D\u3001\u56FD\u969B\u8CBF\u6613\u3001\u5927\u898F\u6A21\u30B7\u30B9\u30C6\u30E0\u3001\u6D77\u5916\u5C55\u958B\u30D6\u30E9\u30F3\u30C9", careerKo: "\uD574\uC678 \uC9C4\uCD9C \uC0AC\uC5C5, \uAD6D\uC81C \uBB34\uC5ED, \uB300\uD615 \uC2DC\uC2A4\uD15C, \uAE00\uB85C\uBC8C \uBE0C\uB79C\uB4DC", careerEn: "Cross-border commerce, international brands & strategy", loveZh: "\u8B1B\u6C42\u79E9\u5E8F\u8207\u672A\u4F86\u85CD\u5716\uFF0C\u9069\u5408\u4E09\u89C0\u4E00\u81F4\u7684\u4E26\u80A9\u5925\u4F34", loveJa: "\u79E9\u5E8F\u3068\u5C06\u6765\u8A2D\u8A08\u3092\u91CD\u3093\u3058\u3001\u4FA1\u5024\u89B3\u3092\u5171\u6709\u3057\u3066\u5171\u306B\u6210\u9577\u3067\u304D\u308B\u76F8\u624B\u304C\u7406\u60F3\u7684\u3067\u3059", loveKo: "\uC9C8\uC11C\uC640 \uBBF8\uB798 \uBE44\uC804\uC744 \uC911\uC2DC\uD574 \uAC00\uCE58\uAD00\uC774 \uC798 \uB9DE\uACE0 \uD568\uAED8 \uC131\uC7A5\uD560 \uB3D9\uBC18\uC790\uC640 \uC5B4\uC6B8\uB824\uC694", loveEn: "Seeks principled, future-oriented partnership" },
  { index: 10, name: "\u8EEB\u5BBF", nameKo: "\uC9C4\uC218(\u8EEB\u5BBF)", romaji: "Shin-shuku (Karasu)", group: "\u8EFD\u8E81\u5BBF", element: "\u6C34", keywordsZh: "\u9748\u6D3B\u61C9\u8B8A\u3001\u4F4E\u8ABF\u751F\u8CA1\u3001\u5584\u7528\u69D3\u687F", keywordsJa: "\u67D4\u8EDF\u6027\u30FB\u96A0\u308C\u305F\u8CA1\u904B\u30FB\u60C5\u5831\u611F\u5EA6", keywordsKo: "\uC720\uC5F0\uD55C \uB300\uC751\uB825, \uC2E4\uC18D \uC788\uB294 \uC7AC\uBB3C\uC6B4, \uB192\uC740 \uC815\uBCF4 \uAC10\uB3C4", keywordsEn: "Agile strategist, quiet wealth compounding", careerZh: "\u8DE8\u754C\u5546\u52D9\u3001\u6295\u8CC7\u5206\u6790\u3001\u9867\u554F\u4EF2\u4ECB\u8207\u6578\u4F4D\u7522\u54C1", careerJa: "\u30C7\u30B8\u30BF\u30EB\u4E8B\u696D\u3001\u6295\u8CC7\u5206\u6790\u3001\u4EF2\u4ECB\u30FB\u30DE\u30C3\u30C1\u30F3\u30B0\u3001\u6226\u7565\u9867\u554F", careerKo: "\uB514\uC9C0\uD138 \uC81C\uD488, \uD22C\uC790 \uBD84\uC11D, \uC911\uAC1C\xB7\uC5F0\uACB0, \uC804\uB7B5 \uC790\uBB38", careerEn: "Digital products, brokerage, strategy & investing", loveZh: "\u9AD4\u8CBC\u654F\u611F\u4F46\u4FDD\u8B77\u8272\u91CD\uFF0C\u719F\u6089\u5F8C\u6975\u6EAB\u67D4\u53EF\u9760", loveJa: "\u7D30\u3084\u304B\u306A\u6C17\u9063\u3044\u304C\u3067\u304D\u308B\u4E00\u65B9\u3001\u5FC3\u3092\u958B\u304F\u307E\u3067\u614E\u91CD\u3002\u4FE1\u983C\u3067\u304D\u308B\u3068\u3068\u3066\u3082\u6E29\u304B\u3044\u3067\u3059", loveKo: "\uC12C\uC138\uD558\uACE0 \uBC30\uB824\uC2EC\uC774 \uAE4A\uC9C0\uB9CC \uCD08\uBC18\uC5D4 \uC2E0\uC911\uD55C \uD3B8\uC774\uC5D0\uC694. \uAC00\uAE4C\uC6CC\uC9C0\uBA74 \uB204\uAD6C\uBCF4\uB2E4 \uB4E0\uB4E0\uD574\uC694", loveEn: "Attentive and gentle once emotional safety is earned" },
  { index: 11, name: "\u89D2\u5BBF", nameKo: "\uAC01\uC218(\u89D2\u5BBF)", romaji: "Kaku-shuku", group: "\u548C\u5584\u5BBF", element: "\u6728", keywordsZh: "\u8D64\u5B50\u71B1\u5FF1\u3001\u7F8E\u611F\u793E\u4EA4\u3001\u89AA\u548C\u5438\u8CB4", keywordsJa: "\u793E\u4EA4\u904B\u30FB\u82E5\u3005\u3057\u3044\u9B45\u529B\u30FB\u611B\u3055\u308C\u529B", keywordsKo: "\uBC1D\uC740 \uCE5C\uD654\uB825, \uAC10\uAC01\uC801 \uC18C\uD1B5, \uADC0\uC778\uC744 \uBD80\uB974\uB294 \uB9E4\uB825", keywordsEn: "Warm charm, social magnetism, aesthetic joy", careerZh: "\u884C\u92B7\u7B56\u5283\u3001\u6642\u5C1A\u751F\u6D3B\u3001\u793E\u7FA4\u904B\u71DF\u8207\u5BA2\u6236\u95DC\u4FC2", careerJa: "\u30DE\u30FC\u30B1\u30C6\u30A3\u30F3\u30B0\u3001\u30E9\u30A4\u30D5\u30B9\u30BF\u30A4\u30EB\u3001\u30B3\u30DF\u30E5\u30CB\u30C6\u30A3\u904B\u55B6\u3001\u5E83\u5831\u30FB\u63A5\u5BA2", careerKo: "\uB9C8\uCF00\uD305 \uAE30\uD68D, \uB77C\uC774\uD504\uC2A4\uD0C0\uC77C, \uCEE4\uBBA4\uB2C8\uD2F0 \uC6B4\uC601, \uACE0\uAC1D \uAD00\uACC4", careerEn: "Marketing, lifestyle brands, community & partnerships", loveZh: "\u559C\u6B61\u8F15\u9B06\u5FEB\u6A02\u7684\u6200\u611B\u7BC0\u594F\uFF0C\u5FCC\u904E\u5EA6\u6C89\u91CD\u58D3\u6291", loveJa: "\u660E\u308B\u304F\u8EFD\u3084\u304B\u306A\u604B\u611B\u30EA\u30BA\u30E0\u3092\u597D\u307F\u3001\u91CD\u3059\u304E\u308B\u7A7A\u6C17\u3088\u308A\u3082\u7B11\u9854\u306E\u591A\u3044\u95A2\u4FC2\u3067\u8F1D\u304D\u307E\u3059", loveKo: "\uC720\uCF8C\uD558\uACE0 \uD3B8\uC548\uD55C \uC5F0\uC560 \uB9AC\uB4EC\uC744 \uC88B\uC544\uD574\uC694. \uBB34\uAC81\uAC8C \uC9D3\uB204\uB974\uAE30\uBCF4\uB2E4 \uC6C3\uC74C\uC774 \uB9CE\uC740 \uAD00\uACC4\uAC00 \uC798 \uB9DE\uC544\uC694", loveEn: "Thrives in joyful, affectionate, communicative bonds" },
  { index: 12, name: "\u4EA2\u5BBF", nameKo: "\uD56D\uC218(\u4EA2\u5BBF)", romaji: "K\u014D-shuku", group: "\u8EFD\u8E81\u5BBF", element: "\u91D1", keywordsZh: "\u6B63\u7FA9\u9AA8\u6C23\u3001\u54C1\u4F4D\u6311\u5254\u3001\u81EA\u7ACB\u81EA\u5F37", keywordsJa: "\u4FE1\u5FF5\u30FB\u30D7\u30E9\u30A4\u30C9\u30FB\u81EA\u7ACB\u3057\u305F\u7F8E\u610F\u8B58", keywordsKo: "\uC62C\uACE7\uC740 \uC2E0\uB150, \uD488\uACA9 \uC788\uB294 \uAE30\uC900, \uC790\uB9BD\uC2EC", keywordsEn: "Principled pride, refined standards, self-reliance", careerZh: "\u6CD5\u5F8B\u5408\u898F\u3001\u9AD8\u7AEF\u8A2D\u8A08\u3001\u7368\u7ACB\u9867\u554F\u8207\u54C1\u8CEA\u628A\u95DC", careerJa: "\u6CD5\u52D9\u30FB\u30B3\u30F3\u30D7\u30E9\u30A4\u30A2\u30F3\u30B9\u3001\u30C7\u30B6\u30A4\u30F3\u76E3\u4FEE\u3001\u72EC\u7ACB\u30B3\u30F3\u30B5\u30EB\u3001\u54C1\u8CEA\u7BA1\u7406", careerKo: "\uBC95\uB960\xB7\uCEF4\uD50C\uB77C\uC774\uC5B8\uC2A4, \uD558\uC774\uC5D4\uB4DC \uB514\uC790\uC778, \uB3C5\uB9BD \uC790\uBB38, \uD488\uC9C8 \uAD00\uB9AC", careerEn: "Law, design direction, independent consulting", loveZh: "\u4E0D\u9858\u5C07\u5C31\u3001\u770B\u91CD\u5C0A\u56B4\u5E73\u7B49\uFF0C\u5FCC\u6577\u884D\u6577\u6F14", loveJa: "\u59A5\u5354\u305B\u305A\u5BFE\u7B49\u306A\u5C0A\u91CD\u3092\u6C42\u3081\u307E\u3059\u3002\u8AA0\u5B9F\u306B\u5411\u304D\u5408\u3063\u3066\u304F\u308C\u308B\u76F8\u624B\u3068\u306F\u6DF1\u3044\u4FE1\u983C\u3092\u7BC9\u3051\u307E\u3059", loveKo: "\uC801\uB2F9\uD788 \uD0C0\uD611\uD558\uC9C0 \uC54A\uACE0 \uB300\uB4F1\uD55C \uC874\uC911\uC744 \uC911\uC2DC\uD574\uC694. \uC131\uC758 \uC5C6\uB294 \uD0DC\uB3C4\uBCF4\uB2E4 \uC9C4\uC815\uC131\uC5D0 \uB9C8\uC74C\uC744 \uC5F4\uC5B4\uC694", loveEn: "Demands dignity, honesty, and mutual respect" },
  { index: 13, name: "\u6C10\u5BBF", nameKo: "\uC800\uC218(\u6C10\u5BBF)", romaji: "Tei-shuku", group: "\u525B\u67D4\u5BBF", element: "\u571F", keywordsZh: "\u5F37\u608D\u76EE\u6A19\u3001\u96B1\u6027\u91CE\u5FC3\u3001\u596A\u6A19\u9AD8\u624B", keywordsJa: "\u52DD\u8CA0\u5F37\u3055\u30FB\u73FE\u5B9F\u7684\u91CE\u5FC3\u30FB\u76EE\u6A19\u9054\u6210", keywordsKo: "\uAC15\uD55C \uC2B9\uBD80\uC695, \uD604\uC2E4\uC801 \uC57C\uB9DD, \uBAA9\uD45C \uB2EC\uC131\uB825", keywordsEn: "Fierce ambition, competitive closer, resilience", careerZh: "\u5546\u696D\u8AC7\u5224\u3001\u5275\u696D\u4E3B\u7406\u3001\u8CC7\u7522\u904B\u4F5C\u8207\u9AD8\u7E3E\u6548\u696D\u52D9", careerJa: "\u8D77\u696D\u30FB\u7D4C\u55B6\u3001\u5546\u8AC7\u30AF\u30ED\u30FC\u30B8\u30F3\u30B0\u3001\u8CC7\u7523\u904B\u7528\u3001\u6210\u679C\u5831\u916C\u30D3\u30B8\u30CD\u30B9", careerKo: "\uCC3D\uC5C5\xB7\uACBD\uC601, \uBE44\uC988\uB2C8\uC2A4 \uD611\uC0C1, \uC790\uC0B0 \uC6B4\uC6A9, \uACE0\uC131\uACFC \uC601\uC5C5", careerEn: "Entrepreneurship, dealmaking, capital growth", loveZh: "\u4F54\u6709\u617E\u8207\u4FDD\u8B77\u617E\u4E26\u5B58\uFF0C\u611B\u4E0A\u5C31\u6703\u5168\u529B\u8B77\u822A", loveJa: "\u60C5\u71B1\u7684\u3067\u5927\u5207\u306A\u4EBA\u3092\u529B\u5F37\u304F\u5B88\u308B\u30BF\u30A4\u30D7\u3002\u88CF\u8868\u306E\u306A\u3044\u8AA0\u5B9F\u306A\u7D46\u3092\u5927\u5207\u306B\u3057\u307E\u3059", loveKo: "\uC0AC\uB791\uD558\uB294 \uC0AC\uB78C\uC744 \uAC15\uD558\uAC8C \uC9C0\uCF1C \uC8FC\uB824\uB294 \uBCF4\uD638 \uBCF8\uB2A5\uC774 \uCEE4\uC694. \uD22C\uBA85\uD558\uACE0 \uD754\uB4E4\uB9BC \uC5C6\uB294 \uC2E0\uB8B0\uB97C \uC6D0\uD574\uC694", loveEn: "Fiercely protective; needs transparent loyalty" },
  { index: 14, name: "\u623F\u5BBF", nameKo: "\uBC29\uC218(\u623F\u5BBF)", romaji: "B\u014D-shuku (Soi)", group: "\u548C\u5584\u5BBF", element: "\u65E5", keywordsZh: "\u5929\u751F\u8CA1\u5EAB\u3001\u8CB4\u6C23\u903C\u4EBA\u3001\u5927\u683C\u5C40\u904B", keywordsJa: "\u6700\u5F37\u306E\u8CA1\u904B\u5BBF\u30FB\u30AB\u30EA\u30B9\u30DE\u30FB\u6C17\u54C1", keywordsKo: "\uD0C0\uACE0\uB09C \uC7AC\uBB3C \uBCF5, \uAE30\uD488, \uD070 \uC2A4\uCF00\uC77C\uC758 \uC6B4", keywordsEn: "Premier wealth mansion, effortless stature", careerZh: "\u8CC7\u672C\u6295\u8CC7\u3001\u5BB6\u65CF\u8CC7\u7522\u3001\u9802\u7D1A\u54C1\u724C\u8207\u9AD8\u968E\u6C7A\u7B56", careerJa: "\u8CC7\u672C\u6295\u8CC7\u3001\u8CC7\u7523\u7BA1\u7406\u3001\u30C8\u30C3\u30D7\u30D6\u30E9\u30F3\u30C9\u3001\u7D4C\u55B6\u610F\u601D\u6C7A\u5B9A", careerKo: "\uC790\uBCF8 \uD22C\uC790, \uC790\uC0B0 \uAD00\uB9AC, \uD504\uB9AC\uBBF8\uC5C4 \uBE0C\uB79C\uB4DC, \uD575\uC2EC \uC758\uC0AC\uACB0\uC815", careerEn: "Capital allocation, executive strategy, premier brands", loveZh: "\u78C1\u5834\u5F37\u5927\u3001\u6CE8\u91CD\u8CEA\u611F\u8207\u9580\u7576\u6236\u5C0D\u7684\u9748\u9B42\u5C64\u6B21", loveJa: "\u5B58\u5728\u611F\u304C\u3042\u308A\u3001\u8CEA\u611F\u3068\u7CBE\u795E\u7684\u306A\u683C\u304C\u91E3\u308A\u5408\u3046\u6210\u719F\u3057\u305F\u30D1\u30FC\u30C8\u30CA\u30FC\u30B7\u30C3\u30D7\u3092\u7BC9\u304D\u307E\u3059", loveKo: "\uC874\uC7AC\uAC10\uC774 \uB69C\uB837\uD574 \uC0B6\uC758 \uACA9\uACFC \uC815\uC2E0\uC801 \uAE4A\uC774\uAC00 \uC5B4\uC6B0\uB7EC\uC9C0\uB294 \uC131\uC219\uD55C \uC778\uC5F0\uC744 \uCD94\uAD6C\uD574\uC694", loveEn: "Magnetic presence seeking high-caliber partnership" },
  { index: 15, name: "\u5FC3\u5BBF", nameKo: "\uC2EC\uC218(\u5FC3\u5BBF)", romaji: "Shin-shuku (Nakago)", group: "\u548C\u5584\u5BBF", element: "\u6708", keywordsZh: "\u96D9\u9762\u9B45\u529B\u3001\u8B80\u5FC3\u516C\u95DC\u3001\u821E\u53F0\u8868\u73FE", keywordsJa: "\u611B\u5B0C\u30FB\u4EBA\u306E\u5FC3\u3092\u63B4\u3080\u529B\u30FB\u4E8C\u9762\u6027", keywordsKo: "\uC0AC\uB78C \uB9C8\uC74C\uC744 \uC0AC\uB85C\uC7A1\uB294 \uB9E4\uB825, \uC2EC\uB9AC \uAC10\uAC01, \uD45C\uD604\uB825", keywordsEn: "Captivating charm, psychological radar, influence", careerZh: "\u516C\u95DC\u50B3\u5A92\u3001\u5FC3\u7406\u9867\u554F\u3001\u500B\u4EBA\u54C1\u724C\u8207\u9AD8\u4FE1\u4EFB\u92B7\u552E", careerJa: "PR\u30FB\u5E83\u5831\u3001\u5FC3\u7406\u30FB\u30B3\u30FC\u30C1\u30F3\u30B0\u3001\u500B\u4EBA\u30D6\u30E9\u30F3\u30C9\u3001\u4FE1\u983C\u69CB\u7BC9\u578B\u55B6\u696D", careerKo: "\uD64D\uBCF4\xB7\uBBF8\uB514\uC5B4, \uC2EC\uB9AC \uC790\uBB38, \uD37C\uC2A4\uB110 \uBE0C\uB79C\uB4DC, \uC2E0\uB8B0 \uAE30\uBC18 \uC138\uC77C\uC988", careerEn: "PR, psychology, creator brands & persuasion", loveZh: "\u6975\u61C2\u71DF\u9020\u6C23\u6C1B\uFF0C\u4F46\u5167\u5FC3\u6975\u9700\u88AB\u771F\u6B63\u770B\u61C2\u8207\u73CD\u60DC", loveJa: "\u5468\u56F2\u3092\u660E\u308B\u304F\u3059\u308B\u83EF\u3084\u304B\u3055\u306E\u5965\u306B\u7E4A\u7D30\u3055\u304C\u3042\u308A\u3001\u672C\u97F3\u3092\u308F\u304B\u3063\u3066\u304F\u308C\u308B\u76F8\u624B\u306B\u5FC3\u3092\u958B\u304D\u307E\u3059", loveKo: "\uBD84\uC704\uAE30\uB97C \uC0B4\uB9AC\uB294 \uAC10\uAC01\uC774 \uB6F0\uC5B4\uB098\uC9C0\uB9CC \uC18D\uC73C\uB85C\uB294 \uB0B4 \uC9C4\uC9DC \uB9C8\uC74C\uC744 \uC54C\uC544\uC8FC\uB294 \uC0AC\uB78C\uC744 \uAE4A\uC774 \uC6D0\uD574\uC694", loveEn: "Warm outwardly while craving deep emotional understanding" },
  { index: 16, name: "\u5C3E\u5BBF", nameKo: "\uBBF8\uC218(\u5C3E\u5BBF)", romaji: "Bi-shuku", group: "\u6BD2\u5BB3\u5BBF", element: "\u706B", keywordsZh: "\u9435\u8840\u6BC5\u529B\u3001\u4E00\u528D\u5C01\u5589\u3001\u5C08\u696D\u767B\u9802", keywordsJa: "\u4E0D\u5C48\u306E\u7CBE\u795E\u30FB\u8077\u4EBA\u9B42\u30FB\u5FB9\u5E95\u529B", keywordsKo: "\uBD88\uAD74\uC758 \uB048\uAE30, \uC804\uBB38\uAC00 \uADFC\uC131, \uB05D\uAE4C\uC9C0 \uD30C\uACE0\uB4DC\uB294 \uC9D1\uC911\uB825", keywordsEn: "Unbreakable grit, deep specialist mastery", careerZh: "\u6838\u5FC3\u7814\u767C\u3001\u7CBE\u5BC6\u5C08\u696D\u3001\u9577\u7DDA\u5275\u696D\u8207\u6280\u8853\u9818\u5C0E", careerJa: "\u7814\u7A76\u958B\u767A\u3001\u533B\u7642\u30FB\u7CBE\u5BC6\u5C02\u9580\u8077\u3001\u9577\u671F\u8D77\u696D\u3001\u6280\u8853\u30EA\u30FC\u30C0\u30FC", careerKo: "\uD575\uC2EC R&D, \uC815\uBC00 \uC804\uBB38\uC9C1, \uC7A5\uAE30 \uCC3D\uC5C5, \uAE30\uC220 \uB9AC\uB354\uC2ED", careerEn: "Deep engineering, specialist leadership & mastery", loveZh: "\u4E0D\u611B\u82B1\u8A00\u5DE7\u8A9E\uFF0C\u7528\u5BE6\u6253\u5BE6\u7684\u627F\u8AFE\u5B88\u8B77\u6240\u611B", loveJa: "\u4E0D\u5668\u7528\u3067\u3082\u771F\u3063\u76F4\u3050\u3067\u3001\u7D04\u675F\u3092\u8AA0\u5B9F\u306B\u5B88\u308A\u629C\u304F\u6DF1\u3044\u611B\u60C5\u306E\u6301\u3061\u4E3B\u3067\u3059", loveKo: "\uD654\uB824\uD55C \uB9D0\uC7AC\uC8FC\uBCF4\uB2E4 \uBB35\uC9C1\uD55C \uC57D\uC18D\uACFC \uD589\uB3D9\uC73C\uB85C \uB05D\uAE4C\uC9C0 \uC9C0\uCF1C \uC8FC\uB294 \uC9C4\uAD6D \uD0C0\uC785\uC774\uC5D0\uC694", loveEn: "Steadfast and sincere; expresses love through action" },
  { index: 17, name: "\u7B95\u5BBF", nameKo: "\uAE30\uC218(\u7B95\u5BBF)", romaji: "Ki-shuku (Mi)", group: "\u731B\u60AA\u5BBF", element: "\u6C34", keywordsZh: "\u76F4\u7387\u723D\u6717\u3001\u8DE8\u5883\u7A81\u7834\u3001\u884C\u52D5\u6D3E", keywordsJa: "\u884C\u52D5\u529B\u30FB\u7387\u76F4\u3055\u30FB\u5927\u80C6\u306A\u958B\u62D3", keywordsKo: "\uC2DC\uC6D0\uD55C \uCD94\uC9C4\uB825, \uC194\uC9C1\uD568, \uACFC\uAC10\uD55C \uAC1C\uCC99\uB825", keywordsEn: "Candid boldness, fast mover, global expansion", careerZh: "\u5546\u696D\u958B\u767C\u3001\u51FA\u6D77\u62D3\u5C55\u3001\u904B\u52D5\u5065\u5EB7\u8207\u5BE6\u6230\u5275\u696D", careerJa: "\u4E8B\u696D\u958B\u767A\u3001\u6D77\u5916\u5C55\u958B\u3001\u30B9\u30DD\u30FC\u30C4\u30FB\u30A6\u30A7\u30EB\u30CD\u30B9\u3001\u5B9F\u8DF5\u578B\u8D77\u696D", careerKo: "\uBE44\uC988\uB2C8\uC2A4 \uAC1C\uBC1C, \uD574\uC678 \uC2DC\uC7A5 \uAC1C\uCC99, \uC2A4\uD3EC\uCE20\xB7\uD5EC\uC2A4, \uC2E4\uC804 \uCC3D\uC5C5", careerEn: "Business expansion, global markets & ventures", loveZh: "\u4E7E\u8106\u4E0D\u62D6\u6CE5\u5E36\u6C34\uFF0C\u6700\u6B23\u8CDE\u76F4\u7403\u5C0D\u6C7A\u7684\u771F\u8AA0\u5C0D\u8C61", loveJa: "\u3055\u3063\u3071\u308A\u3068\u3057\u305F\u7387\u76F4\u3055\u3092\u597D\u307F\u3001\u99C6\u3051\u5F15\u304D\u306E\u306A\u3044\u30B9\u30C8\u30EC\u30FC\u30C8\u306A\u611B\u60C5\u8868\u73FE\u306B\u60F9\u304B\u308C\u307E\u3059", loveKo: "\uC9C8\uC9C8 \uB044\uB294 \uAC78 \uC2EB\uC5B4\uD558\uACE0 \uC194\uC9C1\uD558\uAC8C \uB9C8\uC74C\uC744 \uD45C\uD604\uD558\uB294 \uC2DC\uC6D0\uC2DC\uC6D0\uD55C \uC0C1\uB300\uC640 \uC798 \uB9DE\uC544\uC694", loveEn: "Direct and energetic; hates passive-aggressive games" },
  { index: 18, name: "\u6597\u5BBF", nameKo: "\uB450\uC218(\u6597\u5BBF)", romaji: "To-shuku", group: "\u5B89\u91CD\u5BBF", element: "\u6728", keywordsZh: "\u9006\u98A8\u7FFB\u76E4\u3001\u9AD8\u8CB4\u62B1\u8CA0\u3001\u6DF1\u8B00\u9060\u616E", keywordsJa: "\u30AB\u30EA\u30B9\u30DE\u6027\u30FB\u9006\u5883\u7A81\u7834\u30FB\u5927\u5C40\u89B3", keywordsKo: "\uC5ED\uC804 \uC2B9\uBD80\uB825, \uD070 \uD3EC\uBD80, \uC804\uB7B5\uC801 \uB300\uAD6D\uAD00", keywordsEn: "Strategic stature, thrives in bold turnarounds", careerZh: "\u9AD8\u968E\u7B56\u7565\u3001\u4F01\u696D\u8F49\u578B\u3001\u6295\u8CC7\u9867\u554F\u8207\u9818\u5C0E\u7BA1\u7406", careerJa: "\u7D4C\u55B6\u6226\u7565\u3001\u4E8B\u696D\u518D\u751F\u3001\u6295\u8CC7\u9867\u554F\u3001\u30A8\u30B0\u30BC\u30AF\u30C6\u30A3\u30D6\u7BA1\u7406", careerKo: "\uACE0\uAE09 \uC804\uB7B5, \uC870\uC9C1 \uD601\uC2E0, \uD22C\uC790 \uC790\uBB38, \uACBD\uC601 \uB9AC\uB354\uC2ED", careerEn: "Turnaround leadership, strategy & venture building", loveZh: "\u6B23\u8CDE\u80FD\u4E26\u80A9\u6210\u9577\u3001\u773C\u754C\u958B\u95CA\u7684\u9748\u9B42\u76DF\u53CB", loveJa: "\u9AD8\u3044\u5FD7\u3092\u5206\u304B\u3061\u5408\u3044\u3001\u4E92\u3044\u306B\u9AD8\u3081\u5408\u3048\u308B\u8996\u91CE\u306E\u5E83\u3044\u30D1\u30FC\u30C8\u30CA\u30FC\u306B\u60F9\u304B\u308C\u307E\u3059", loveKo: "\uC2DC\uC57C\uAC00 \uB113\uACE0 \uD568\uAED8 \uC131\uC7A5\uD560 \uC218 \uC788\uB294 \uB4E0\uB4E0\uD55C \uC778\uC0DD \uB3D9\uBC18\uC790\uC5D0\uAC8C \uB9C8\uC74C\uC774 \uC5F4\uB824\uC694", loveEn: "Drawn to ambitious, visionary equals" },
  { index: 19, name: "\u5973\u5BBF", nameKo: "\uC5EC\uC218(\u5973\u5BBF)", romaji: "Jo-shuku", group: "\u8EFD\u8E81\u5BBF", element: "\u571F", keywordsZh: "\u5BE6\u52D9\u638C\u63A7\u3001\u6B0A\u8CAC\u5206\u660E\u3001\u5BE6\u529B\u722C\u5347", keywordsJa: "\u5B9F\u52D9\u529B\u30FB\u7BA1\u7406\u80FD\u529B\u30FB\u7740\u5B9F\u306A\u6607\u9032", keywordsKo: "\uD0C4\uD0C4\uD55C \uC2E4\uBB34\uB825, \uCCB4\uACC4\uC801 \uAD00\uB9AC, \uC2E4\uB825 \uAE30\uBC18 \uC131\uC7A5", keywordsEn: "Disciplined operator, authority through merit", careerZh: "\u4F01\u696D\u904B\u71DF\u3001\u8CA1\u52D9\u6CD5\u52D9\u3001\u7D44\u7E54\u7BA1\u7406\u8207\u9AD8\u6A19\u6E96\u4EA4\u4ED8", careerJa: "\u4E8B\u696D\u904B\u55B6\u3001\u8CA1\u52D9\u30FB\u6CD5\u52D9\u3001\u30DE\u30CD\u30B8\u30E1\u30F3\u30C8\u3001\u9AD8\u54C1\u8CEA\u306A\u5B9F\u884C\u7BA1\u7406", careerKo: "\uAE30\uC5C5 \uC6B4\uC601, \uC7AC\uBB34\xB7\uBC95\uBB34, \uC870\uC9C1 \uAD00\uB9AC, \uC815\uAD50\uD55C \uD504\uB85C\uC81D\uD2B8 \uC6B4\uC601", careerEn: "Operations, finance, governance & leadership", loveZh: "\u52D9\u5BE6\u91CD\u627F\u8AFE\uFF0C\u770B\u91CD\u5169\u4EBA\u5171\u540C\u5EFA\u7ACB\u7684\u73FE\u5BE6\u751F\u6D3B\u54C1\u8CEA", loveJa: "\u5805\u5B9F\u3067\u8AA0\u5B9F\u3002\u4E8C\u4EBA\u3067\u7BC9\u304F\u66AE\u3089\u3057\u306E\u5B89\u5B9A\u3068\u8CAC\u4EFB\u611F\u3092\u4F55\u3088\u308A\u5927\u5207\u306B\u3057\u307E\u3059", loveKo: "\uD604\uC2E4\uC801\uC774\uACE0 \uCC45\uC784\uAC10\uC774 \uAC15\uD574 \uD568\uAED8 \uB9CC\uB4E4\uC5B4 \uAC00\uB294 \uC548\uC815\uB41C \uC77C\uC0C1\uC744 \uAC00\uC7A5 \uC18C\uC911\uD788 \uC5EC\uACA8\uC694", loveEn: "Practical, loyal, invested in tangible shared life" },
  { index: 20, name: "\u865A\u5BBF", nameKo: "\uD5C8\uC218(\u865A\u5BBF)", romaji: "Kyo-shuku", group: "\u8EFD\u8E81\u5BBF", element: "\u65E5", keywordsZh: "\u9AD8\u7DAD\u76F4\u89BA\u3001\u8DE8\u754C\u7F8E\u5B78\u3001\u795E\u79D8\u6C23\u8CEA", keywordsJa: "\u72EC\u7279\u306E\u611F\u6027\u30FB\u9AD8\u3044\u7406\u60F3\u30FB\u5148\u898B\u6027", keywordsKo: "\uB3C5\uCC3D\uC801 \uAC10\uC131, \uB192\uC740 \uC774\uC0C1, \uC2DC\uB300\uB97C \uC55E\uC11C\uB294 \uC9C1\uAD00", keywordsEn: "Elevated intuition, ahead-of-the-curve vision", careerZh: "\u524D\u77BB\u79D1\u6280\u3001\u54C1\u724C\u7F8E\u5B78\u3001\u7814\u7A76\u667A\u5EAB\u8207\u7368\u7ACB\u5275\u4F5C", careerJa: "\u5148\u7AEF\u30C6\u30AF\u30CE\u30ED\u30B8\u30FC\u3001\u30D6\u30E9\u30F3\u30C9\u7F8E\u5B66\u3001\u30B7\u30F3\u30AF\u30BF\u30F3\u30AF\u3001\u5275\u4F5C\u8868\u73FE", careerKo: "\uBBF8\uB798 \uAE30\uC220, \uBE0C\uB79C\uB4DC \uBBF8\uD559, \uC5F0\uAD6C\xB7\uC2F1\uD06C\uD0F1\uD06C, \uB3C5\uB9BD \uCC3D\uC791", careerEn: "Frontier tech, brand vision, research & art", loveZh: "\u91CD\u7CBE\u795E\u9ED8\u5951\u5927\u65BC\u4FD7\u5957\u5F62\u5F0F\uFF0C\u9700\u8981\u61C2\u4F60\u7684\u77E5\u97F3", loveJa: "\u4E16\u9593\u4F53\u3088\u308A\u3082\u6DF1\u3044\u7CBE\u795E\u7684\u5171\u9CF4\u3092\u91CD\u3093\u3058\u3001\u81EA\u5206\u306E\u4E16\u754C\u89B3\u3092\u7406\u89E3\u3057\u3066\u304F\u308C\u308B\u76F8\u624B\u3092\u6C42\u3081\u307E\u3059", loveKo: "\uD615\uC2DD\uC801\uC778 \uD2C0\uBCF4\uB2E4 \uAE4A\uC740 \uC815\uC2E0\uC801 \uAD50\uAC10\uC744 \uC911\uC2DC\uD574 \uB0B4 \uC138\uACC4\uAD00\uC744 \uC774\uD574\uD574 \uC8FC\uB294 \uC18C\uC6B8\uBA54\uC774\uD2B8\uB97C \uC6D0\uD574\uC694", loveEn: "Prioritizes deep mental resonance over convention" },
  { index: 21, name: "\u5371\u5BBF", nameKo: "\uC704\uC218(\u5371\u5BBF)", romaji: "Ki-shuku (Umiyame)", group: "\u8EFD\u8E81\u5BBF", element: "\u6708", keywordsZh: "\u6F6E\u6D41\u5148\u92D2\u3001\u591A\u8B8A\u5275\u610F\u3001\u9B45\u529B\u51FA\u773E", keywordsJa: "\u30C8\u30EC\u30F3\u30C9\u611F\u899A\u30FB\u81EA\u7531\u306A\u767A\u60F3\u30FB\u90FD\u4F1A\u7684\u9B45\u529B", keywordsKo: "\uD2B8\uB80C\uB4DC \uAC10\uAC01, \uC790\uC720\uB85C\uC6B4 \uBC1C\uC0C1, \uC138\uB828\uB41C \uB9E4\uB825", keywordsEn: "Trendsetter flair, creative agility, urban charm", careerZh: "\u6578\u4F4D\u5167\u5BB9\u3001\u6642\u5C1A\u5A92\u9AD4\u3001\u7522\u54C1\u8A2D\u8A08\u8207\u5275\u65B0\u884C\u92B7", careerJa: "\u30C7\u30B8\u30BF\u30EB\u30B3\u30F3\u30C6\u30F3\u30C4\u3001\u30D5\u30A1\u30C3\u30B7\u30E7\u30F3\u3001\u30D7\u30ED\u30C0\u30AF\u30C8\u30C7\u30B6\u30A4\u30F3\u3001\u4F01\u753B\u5E83\u5831", careerKo: "\uB514\uC9C0\uD138 \uCF58\uD150\uCE20, \uD328\uC158\xB7\uBBF8\uB514\uC5B4, \uD504\uB85C\uB355\uD2B8 \uB514\uC790\uC778, \uD601\uC2E0 \uB9C8\uCF00\uD305", careerEn: "Digital media, fashion, creative product & growth", loveZh: "\u8A0E\u53AD\u6C89\u60B6\u675F\u7E1B\uFF0C\u559C\u6B61\u4FDD\u6709\u65B0\u9BAE\u611F\u8207\u4E92\u76F8\u555F\u767C\u7684\u95DC\u4FC2", loveJa: "\u30DE\u30F3\u30CD\u30EA\u3084\u675F\u7E1B\u3092\u5ACC\u3044\u3001\u523A\u6FC0\u3068\u65B0\u9BAE\u3055\u3092\u5206\u304B\u3061\u5408\u3048\u308B\u30D1\u30FC\u30C8\u30CA\u30FC\u30B7\u30C3\u30D7\u3092\u597D\u307F\u307E\u3059", loveKo: "\uC9C0\uB8E8\uD568\uACFC \uAD6C\uC18D\uC744 \uC2EB\uC5B4\uD574 \uC11C\uB85C \uC601\uAC10\uC744 \uC8FC\uACE0\uBC1B\uC73C\uBA70 \uC2E0\uC120\uD568\uC744 \uC720\uC9C0\uD558\uB294 \uAD00\uACC4\uAC00 \uC798 \uB9DE\uC544\uC694", loveEn: "Needs freshness, wit, and mutual inspiration" },
  { index: 22, name: "\u5BA4\u5BBF", nameKo: "\uC2E4\uC218(\u5BA4\u5BBF)", romaji: "Shitsu-shuku", group: "\u731B\u60AA\u5BBF", element: "\u706B", keywordsZh: "\u5927\u958B\u5927\u5408\u3001\u5F37\u5927\u9818\u8896\u3001\u5BE6\u696D\u8CA1\u6C23", keywordsJa: "\u5727\u5012\u7684\u30D0\u30A4\u30BF\u30EA\u30C6\u30A3\u30FB\u72EC\u7ACB\u6210\u529F\u30FB\u89AA\u5206\u808C", keywordsKo: "\uC555\uB3C4\uC801 \uCD94\uC9C4\uB825, \uB3C5\uB9BD \uC131\uACF5 \uAE30\uC9C8, \uD1B5 \uD070 \uB9AC\uB354\uC2ED", keywordsEn: "Commanding vitality, founder energy, bold wealth", careerZh: "\u5275\u8FA6\u4EBA\u3001\u4F01\u696D\u9AD8\u7BA1\u3001\u8CC7\u672C\u904B\u4F5C\u8207\u5927\u578B\u5546\u696D\u9805\u76EE", careerJa: "\u8D77\u696D\u5BB6\u3001\u7D4C\u55B6\u5E79\u90E8\u3001\u5927\u898F\u6A21\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u3001\u8CC7\u672C\u6226\u7565", careerKo: "\uCC3D\uC5C5\uAC00, \uACBD\uC601 \uC784\uC6D0, \uC790\uBCF8 \uC6B4\uC6A9, \uB300\uD615 \uBE44\uC988\uB2C8\uC2A4 \uD504\uB85C\uC81D\uD2B8", careerEn: "Founder leadership, executive scale & bold deals", loveZh: "\u8C6A\u723D\u7F69\u4EBA\u3001\u611B\u5F97\u7099\u71B1\uFF0C\u5B9C\u914D\u6C89\u7A69\u7D30\u81A9\u7684\u4E92\u88DC\u4F34\u4FB6", loveJa: "\u60C5\u71B1\u7684\u3067\u9762\u5012\u898B\u304C\u826F\u304F\u3001\u7A4F\u3084\u304B\u3067\u7D30\u3084\u304B\u306A\u6C17\u914D\u308A\u304C\u3067\u304D\u308B\u76F8\u624B\u3068\u597D\u30D0\u30E9\u30F3\u30B9\u3067\u3059", loveKo: "\uD654\uB048\uD558\uACE0 \uB0B4 \uC0AC\uB78C\uC744 \uC798 \uCC59\uAE30\uB294 \uD3B8\uC774\uB77C \uCC28\uBD84\uD558\uACE0 \uC12C\uC138\uD558\uAC8C \uBC1B\uCCD0 \uC8FC\uB294 \uC0C1\uB300\uC640 \uADE0\uD615\uC774 \uC88B\uC544\uC694", loveEn: "Warm, bold, protective; pairs well with calm anchors" },
  { index: 23, name: "\u58C1\u5BBF", nameKo: "\uBCBD\uC218(\u58C1\u5BBF)", romaji: "Heki-shuku", group: "\u5B89\u91CD\u5BBF", element: "\u6C34", keywordsZh: "\u5E55\u5F8C\u667A\u56CA\u3001\u7A69\u5B9A\u8CA1\u5EAB\u3001\u8CB4\u4EBA\u8A17\u8209", keywordsJa: "\u53C2\u8B00\u529B\u30FB\u5805\u5B9F\u306A\u8CA1\u904B\u30FB\u4FE1\u983C\u306E\u8981", keywordsKo: "\uB4E0\uB4E0\uD55C \uCC38\uBAA8\uB825, \uD0C4\uD0C4\uD55C \uC7AC\uBB3C\uC6B4, \uC2E0\uB8B0\uC758 \uC911\uC2EC", keywordsEn: "Trusted strategist, quiet prosperity, loyal anchor", careerZh: "\u7B56\u7565\u5E55\u50DA\u3001\u6295\u8CC7\u7814\u7A76\u3001\u6280\u8853\u67B6\u69CB\u8207\u9AD8\u4FE1\u4EFB\u9867\u554F", careerJa: "\u6226\u7565\u53C2\u8B00\u3001\u6295\u8CC7\u8ABF\u67FB\u3001\u30A2\u30FC\u30AD\u30C6\u30AF\u30C1\u30E3\u8A2D\u8A08\u3001\u4FE1\u983C\u91CD\u8996\u306E\u9867\u554F\u696D", careerKo: "\uC804\uB7B5 \uCC38\uBAA8, \uD22C\uC790 \uB9AC\uC11C\uCE58, \uAE30\uC220 \uC544\uD0A4\uD14D\uCC98, \uC2E0\uB8B0 \uAE30\uBC18 \uC790\uBB38", careerEn: "Chief strategist, architecture, investing & advisory", loveZh: "\u7D30\u6C34\u9577\u6D41\u578B\u4F34\u4FB6\uFF0C\u8D8A\u76F8\u8655\u8D8A\u986F\u5B89\u5FC3\u53EF\u9760", loveJa: "\u6D3E\u624B\u3055\u3088\u308A\u8AA0\u5B9F\u306A\u652F\u3048\u5408\u3044\u3092\u5927\u5207\u306B\u3057\u3001\u6642\u9593\u3092\u91CD\u306D\u308B\u307B\u3069\u5B89\u5FC3\u611F\u304C\u6DF1\u307E\u308A\u307E\u3059", loveKo: "\uC2DC\uAC04\uC774 \uC9C0\uB0A0\uC218\uB85D \uC9C4\uAC00\uAC00 \uB4DC\uB7EC\uB098\uB294 \uC2A4\uD0C0\uC77C\uB85C, \uC794\uC794\uD558\uACE0 \uB4E0\uB4E0\uD55C \uC2E0\uB8B0\uB97C \uC313\uC544 \uAC00\uC694", loveEn: "Steady, nurturing, builds deep enduring trust" },
  { index: 24, name: "\u594E\u5BBF", nameKo: "\uADDC\uC218(\u594E\u5BBF)", romaji: "Kei-shuku", group: "\u548C\u5584\u5BBF", element: "\u6728", keywordsZh: "\u6587\u96C5\u535A\u5B78\u3001\u9AD8\u5C1A\u53E3\u7891\u3001\u798F\u6FA4\u7DBF\u9577", keywordsJa: "\u77E5\u6027\u3068\u6C17\u54C1\u30FB\u826F\u7E01\u904B\u30FB\u8AA0\u5B9F\u306A\u6210\u529F", keywordsKo: "\uC9C0\uC131\uACFC \uD488\uACA9, \uC88B\uC740 \uD3C9\uD310, \uAFB8\uC900\uD55C \uBCF5\uB85D", keywordsEn: "Cultured wisdom, clean reputation, steady luck", careerZh: "\u6587\u5316\u51FA\u7248\u3001\u6559\u80B2\u7814\u7A76\u3001\u570B\u969B\u9867\u554F\u8207\u54C1\u724C\u4FE1\u4EFB\u5EFA\u8A2D", careerJa: "\u51FA\u7248\u30FB\u6587\u5316\u3001\u6559\u80B2\u7814\u7A76\u3001\u56FD\u969B\u30A2\u30C9\u30D0\u30A4\u30B6\u30EA\u30FC\u3001\u30D6\u30E9\u30F3\u30C9\u4FE1\u983C\u69CB\u7BC9", careerKo: "\uBB38\uD654\xB7\uCD9C\uD310, \uAD50\uC721\xB7\uC5F0\uAD6C, \uAD6D\uC81C \uC790\uBB38, \uBE0C\uB79C\uB4DC \uC2E0\uB8B0 \uAD6C\uCD95", careerEn: "Publishing, education, advisory & global trust roles", loveZh: "\u91CD\u8996\u8AA0\u4FE1\u8207\u7CBE\u795E\u5171\u9CF4\uFF0C\u5BB9\u6613\u7D50\u8B58\u512A\u8CEA\u9577\u9060\u6B63\u7DE3", loveJa: "\u8AA0\u5B9F\u3055\u3068\u77E5\u7684\u306A\u8ABF\u548C\u3092\u91CD\u3093\u3058\u3001\u843D\u3061\u7740\u3044\u305F\u826F\u7E01\u3092\u5F15\u304D\u5BC4\u305B\u3084\u3059\u3044\u5BBF\u3067\u3059", loveKo: "\uC2E0\uB8B0\uC640 \uC815\uC2E0\uC801 \uAD50\uAC10\uC744 \uC911\uC2DC\uD574 \uD488\uACA9 \uC788\uACE0 \uC624\uB798\uAC00\uB294 \uC88B\uC740 \uC778\uC5F0\uC744 \uB9CC\uB098\uAE30 \uC26C\uC6CC\uC694", loveEn: "Attracts sincere, cultured long-term partnerships" },
  { index: 25, name: "\u5A41\u5BBF", nameKo: "\uB204\uC218(\u5A41\u5BBF)", romaji: "R\u014D-shuku", group: "\u6025\u901F\u5BBF", element: "\u91D1", keywordsZh: "\u654F\u6377\u7CBE\u660E\u3001\u591A\u624D\u8B8A\u73FE\u3001\u5584\u6293\u98A8\u53E3", keywordsJa: "\u5668\u7528\u3055\u30FB\u30D3\u30B8\u30CD\u30B9\u30BB\u30F3\u30B9\u30FB\u81E8\u6A5F\u5FDC\u5909", keywordsKo: "\uAE30\uBBFC\uD55C \uBE44\uC988\uB2C8\uC2A4 \uAC10\uAC01, \uB2E4\uC7AC\uB2E4\uB2A5, \uC720\uC5F0\uD55C \uAE30\uD68C \uD3EC\uCC29", keywordsEn: "Sharp commercial agility, multi-talented closer", careerZh: "\u8DE8\u754C\u96FB\u5546\u3001\u7522\u54C1\u7D93\u7406\u3001\u6295\u8CC7\u4EA4\u6613\u8207\u9AD8\u6548\u7387\u9867\u554F", careerJa: "EC\u30FB\u65B0\u898F\u4E8B\u696D\u3001\u30D7\u30ED\u30C0\u30AF\u30C8\u7BA1\u7406\u3001\u6295\u8CC7\u30FB\u30C8\u30EC\u30FC\u30C7\u30A3\u30F3\u30B0\u3001\u5B9F\u52D9\u9867\u554F", careerKo: "\uCEE4\uBA38\uC2A4, \uD504\uB85C\uB355\uD2B8 \uB9E4\uB2C8\uC9C0\uBA3C\uD2B8, \uD22C\uC790\xB7\uAC70\uB798, \uC2E4\uBB34 \uCEE8\uC124\uD305", careerEn: "E-commerce, product leadership, consulting & trade", loveZh: "\u61C2\u5206\u5BF8\u53C8\u8CBC\u5FC3\uFF0C\u91CD\u8996\u76F8\u8655\u6548\u7387\u8207\u4E09\u89C0\u5951\u5408", loveJa: "\u6C17\u914D\u308A\u4E0A\u624B\u3067\u30D0\u30E9\u30F3\u30B9\u611F\u899A\u306B\u512A\u308C\u3001\u7121\u7406\u306E\u306A\u3044\u5FC3\u5730\u3088\u3044\u8DDD\u96E2\u611F\u3092\u597D\u307F\u307E\u3059", loveKo: "\uC13C\uC2A4 \uC788\uACE0 \uBC30\uB824\uC2EC\uC774 \uC88B\uC544 \uBD88\uD544\uC694\uD55C \uAC10\uC815 \uC18C\uBAA8 \uC5C6\uC774 \uD569\uC774 \uC798 \uB9DE\uB294 \uC5F0\uC560\uB97C \uC120\uD638\uD574\uC694", loveEn: "Attentive and savvy; seeks smart, low-drama alignment" },
  { index: 26, name: "\u80C3\u5BBF", nameKo: "\uC704\uC218(\u80C3\u5BBF)", romaji: "I-shuku", group: "\u6025\u901F\u5BBF", element: "\u571F", keywordsZh: "\u7206\u767C\u529B\u5F37\u3001\u81BD\u8B58\u904E\u4EBA\u3001\u958B\u5275\u5148\u92D2", keywordsJa: "\u7A81\u7834\u529B\u30FB\u8CA0\u3051\u305A\u5ACC\u3044\u30FB\u81EA\u7ACB\u6210\u529F", keywordsKo: "\uAC15\uD55C \uD3ED\uBC1C\uB825, \uACFC\uAC10\uD55C \uB2F4\uB825, \uAC1C\uCC99\uC790 \uAE30\uC9C8", keywordsEn: "High-voltage ambition, fearless self-starter", careerZh: "\u7368\u7ACB\u5275\u696D\u3001\u9AD8\u589E\u9577\u7522\u54C1\u3001\u7AF6\u6280\u578B\u5546\u696D\u8207\u5371\u6A5F\u8655\u7406", careerJa: "\u72EC\u7ACB\u8D77\u696D\u3001\u6025\u6210\u9577\u30D7\u30ED\u30C0\u30AF\u30C8\u3001\u7AF6\u4E89\u9818\u57DF\u306E\u30D3\u30B8\u30CD\u30B9\u3001\u5371\u6A5F\u7A81\u7834", careerKo: "\uB3C5\uB9BD \uCC3D\uC5C5, \uACE0\uC131\uC7A5 \uD504\uB85C\uB355\uD2B8, \uACBD\uC7C1\uC801 \uBE44\uC988\uB2C8\uC2A4, \uC704\uAE30 \uB3CC\uD30C", careerEn: "High-growth ventures, bold launches & turnaround wins", loveZh: "\u76F4\u63A5\u71B1\u70C8\u3001\u91CD\u8996\u8AA0\u5BE6\u8207\u5BE6\u529B\u5C0D\u7B49\u7684\u96D9\u5F37\u95DC\u4FC2", loveJa: "\u30B9\u30C8\u30EC\u30FC\u30C8\u3067\u60C5\u71B1\u7684\u3002\u7387\u76F4\u306B\u5411\u304D\u5408\u3044\u5C0A\u656C\u3057\u5408\u3048\u308B\u5BFE\u7B49\u306A\u95A2\u4FC2\u3067\u8F1D\u304D\u307E\u3059", loveKo: "\uC194\uC9C1\uD558\uACE0 \uC5F4\uC815\uC801\uC774\uC5D0\uC694. \uC9C4\uC815\uC131 \uC788\uAC8C \uB9DE\uC11C\uBA70 \uC11C\uB85C \uC874\uC911\uD560 \uC218 \uC788\uB294 \uB300\uB4F1\uD55C \uAD00\uACC4\uC5D0\uC11C \uBE5B\uB098\uC694", loveEn: "Intense and candid; thrives with strong, honest equals" }
];
var LUNAR_MONTH_START_IDX = [22, 24, 26, 1, 3, 5, 8, 11, 13, 15, 18, 20];
var ANNUAL_9_CYCLE = [
  {
    title: {
      en: "Ei (Prosperity & Peak Expansion)",
      ja: "\u6804\u306E\u5E74\uFF08\u5927\u5409\u30FB\u767A\u5C55\u671F\uFF09",
      ko: "\uC601(\u6804)\uC758 \uD574 (\uB300\uAE38 \xB7 \uD655\uC7A5 \uC804\uC131\uAE30)",
      zh: "\u6804\u306E\u5E74\uFF08\u5927\u5409\u30FB\u64F4\u5F35\u8C50\u6536\uFF09"
    },
    tier: "peak",
    guide: {
      en: "Peak Sukuyo expansion year: prime for launches, promotions & commitments.",
      ja: "\u5BBF\u66DC\u4E5D\u5E74\u5468\u671F\u3067\u6700\u3082\u52E2\u3044\u306E\u3042\u308B\u653B\u3081\u306E\u5E74\u3067\u3059\u3002\u6607\u9032\u4EA4\u6E09\u30FB\u65B0\u898F\u4E8B\u696D\u30FB\u5A5A\u7D04\u306A\u3069\u5927\u304D\u306A\u524D\u9032\u306B\u6700\u9069\u3067\u3059\u3002",
      ko: "\uC219\uC694 9\uB144 \uC8FC\uAE30 \uC911 \uAC00\uC7A5 \uD798\uCC2C \uC0C1\uC2B9\uAE30\uC608\uC694. \uC5F0\uBD09 \uD611\uC0C1, \uCC3D\uC5C5\xB7\uB860\uCE6D, \uACB0\uD63C \uD655\uC815 \uB4F1 \uC911\uC694\uD55C \uB3C4\uC804\uC5D0 \uC544\uC8FC \uC720\uB9AC\uD574\uC694.",
      zh: "\u5BBF\u66DC\u4E5D\u5E74\u9031\u671F\u6700\u5F37\u9032\u653B\u5E74\uFF1A\u6700\u5229\u8AC7\u85AA\u3001\u5275\u696D\u767C\u8868\u3001\u8DE8\u570B\u62D3\u5C55\u8207\u6B63\u7DE3\u5B9A\u8ABF\u3002"
    }
  },
  {
    title: {
      en: "Sui (Recalibration & Quiet Rest)",
      ja: "\u8870\u306E\u5E74\uFF08\u8ABF\u6574\u30FB\u5145\u96FB\u671F\uFF09",
      ko: "\uC1E0(\u8870)\uC758 \uD574 (\uC870\uC815 \xB7 \uCDA9\uC804\uAE30)",
      zh: "\u8870\u306E\u5E74\uFF08\u8ABF\u6574\u30FB\u4F4E\u8ABF\u990A\u7CBE\uFF09"
    },
    tier: "caution",
    guide: {
      en: "Conservation year: protect health, prune drains, avoid impulsive overreach.",
      ja: "\u7121\u7406\u306A\u62E1\u5927\u3088\u308A\u5B88\u308A\u3068\u30E1\u30F3\u30C6\u30CA\u30F3\u30B9\u304C\u8CE2\u660E\u306A\u5E74\u3067\u3059\u3002\u6D88\u8017\u3059\u308B\u4ED8\u304D\u5408\u3044\u3092\u6E1B\u3089\u3057\u3001\u4F53\u8ABF\u3068\u571F\u53F0\u3092\u6574\u3048\u307E\u3057\u3087\u3046\u3002",
      ko: "\uBB34\uB9AC\uD55C \uD655\uC7A5\uBCF4\uB2E4 \uC218\uBE44\uC640 \uD734\uC2DD\uC774 \uB0A8\uB294 \uD574\uC608\uC694. \uC5D0\uB108\uC9C0\uB97C \uBE7C\uB294 \uC778\uB9E5\uC744 \uC815\uB9AC\uD558\uACE0 \uAC74\uAC15\uACFC \uB0B4\uC2E4\uC744 \uB2E4\uC838 \uB450\uC138\uC694.",
      zh: "\u5916\u5728\u963B\u529B\u8F03\u5927\uFF0C\u5B9C\u5B88\u4E0D\u5B9C\u653B\u2014\u2014\u6E1B\u5C11\u8017\u80FD\u793E\u4EA4\u3001\u512A\u5316\u5E95\u76E4\u8207\u7167\u9867\u5065\u5EB7\u6700\u5212\u7B97\u3002"
    }
  },
  {
    title: {
      en: "An (Stability & Safe Movement)",
      ja: "\u5B89\u306E\u5E74\uFF08\u5B89\u5B9A\u30FB\u597D\u8ABF\u671F\uFF09",
      ko: "\uC548(\u5B89)\uC758 \uD574 (\uC548\uC815 \xB7 \uC21C\uD0C4\uAE30)",
      zh: "\u5B89\u306E\u5E74\uFF08\u7A69\u5065\u30FB\u5B89\u9813\u64F4\u5C55\uFF09"
    },
    tier: "steady",
    guide: {
      en: "Grounded year favorable for relocation, steady cashflow & long-term planning.",
      ja: "\u5FC3\u304C\u843D\u3061\u7740\u304D\u3001\u5F15\u8D8A\u3057\u30FB\u65C5\u884C\u30FB\u4F4F\u307E\u3044\u9078\u3073\u3084\u5B89\u5B9A\u3057\u305F\u8CC7\u7523\u5F62\u6210\u304C\u30B9\u30E0\u30FC\u30BA\u306B\u9032\u3080\u7A4F\u3084\u304B\u306A\u597D\u8ABF\u671F\u3067\u3059\u3002",
      ko: "\uB9C8\uC74C\uC774 \uCC28\uBD84\uD574\uC9C0\uACE0 \uC774\uC0AC\xB7\uCD9C\uC7A5\xB7\uC8FC\uAC70 \uB9C8\uB828, \uC548\uC815\uC801\uC778 \uD604\uAE08 \uD750\uB984 \uCD95\uC801\uC774 \uB9E4\uB044\uB7FD\uAC8C \uD480\uB9AC\uB294 \uD574\uC608\uC694.",
      zh: "\u5FC3\u5883\u5B89\u7A69\u4E14\u5229\u642C\u9077\u3001\u51FA\u5DEE\u3001\u7F6E\u7522\u8207\u7A69\u5B9A\u7D2F\u7A4D\u73FE\u91D1\u6D41\u3002"
    }
  },
  {
    title: {
      en: "Ki (Dynamic Opportunity)",
      ja: "\u5371\u306E\u5E74\uFF08\u30C1\u30E3\u30F3\u30B9\u30FB\u5B9F\u529B\u767A\u63EE\uFF09",
      ko: "\uC704(\u5371)\uC758 \uD574 (\uAE30\uD68C \xB7 \uC2E4\uB825 \uBC1C\uD718\uAE30)",
      zh: "\u5371\u306E\u5E74\uFF08\u6A5F\u9047\u30FB\u96AA\u4E2D\u5E36\u8CA1\uFF09"
    },
    tier: "steady",
    guide: {
      en: "High-visibility work opportunities\u2014lean in selectively while guarding stamina.",
      ja: "\u4ED5\u4E8B\u3084\u526F\u696D\u3067\u5B9F\u529B\u3092\u793A\u3059\u597D\u6A5F\u304C\u5897\u3048\u308B\u5E74\u3067\u3059\u3002\u4F53\u529B\u914D\u5206\u3092\u610F\u8B58\u3057\u3064\u3064\u3001\u76EE\u7ACB\u3064\u6848\u4EF6\u306B\u306F\u524D\u5411\u304D\u306B\u6311\u6226\u3057\u307E\u3057\u3087\u3046\u3002",
      ko: "\uC9C1\uC7A5\uACFC \uC0AC\uC774\uB4DC \uD504\uB85C\uC81D\uD2B8\uC5D0\uC11C \uC2E4\uB825\uC744 \uBCF4\uC5EC\uC904 \uAE30\uD68C\uAC00 \uB9CE\uC544\uC694. \uCCB4\uB825\uB9CC \uCC59\uAE30\uBA74\uC11C \uD575\uC2EC \uACFC\uC81C\uC5D0 \uACFC\uAC10\uD788 \uB3C4\uC804\uD574 \uBCF4\uC138\uC694.",
      zh: "\u5DE5\u4F5C\u8207\u526F\u696D\u8868\u73FE\u6A5F\u6703\u6975\u591A\uFF0C\u8D8A\u6562\u627F\u63A5\u65B0\u4EFB\u52D9\u8D8A\u80FD\u64F4\u5927\u80FD\u898B\u5EA6\uFF0C\u552F\u7559\u610F\u9AD4\u529B\u3002"
    }
  },
  {
    title: {
      en: "Sei (Achievement & Harvest)",
      ja: "\u6210\u306E\u5E74\uFF08\u5927\u5409\u30FB\u6210\u5C31\u671F\uFF09",
      ko: "\uC131(\u6210)\uC758 \uD574 (\uB300\uAE38 \xB7 \uC131\uACFC \uC218\uD655\uAE30)",
      zh: "\u6210\u306E\u5E74\uFF08\u5927\u5409\u30FB\u6210\u679C\u6536\u5272\uFF09"
    },
    tier: "peak",
    guide: {
      en: "Flagship harvest year for contracts, promotions, credentials & tangible wins.",
      ja: "\u3053\u308C\u307E\u3067\u306E\u7A4D\u307F\u4E0A\u3052\u304C\u5F62\u306B\u306A\u308B\u6210\u5C31\u306E\u5E74\u3067\u3059\u3002\u5951\u7D04\u7DE0\u7D50\u30FB\u6607\u683C\u30FB\u8CC7\u683C\u53D6\u5F97\u30FB\u53CE\u76CA\u5316\u306B\u5927\u304D\u306A\u8FFD\u3044\u98A8\u304C\u5439\u304D\u307E\u3059\u3002",
      ko: "\uADF8\uB3D9\uC548 \uC313\uC544 \uC628 \uB178\uB825\uC774 \uB69C\uB837\uD55C \uACB0\uC2E4\uB85C \uB3CC\uC544\uC624\uB294 \uC131\uCDE8\uC758 \uD574\uC608\uC694. \uACC4\uC57D\xB7\uC2B9\uC9C4\xB7\uC790\uACA9 \uCDE8\uB4DD\uACFC \uC218\uC775 \uD655\uC815\uC5D0 \uCD5C\uACE0\uC608\uC694.",
      zh: "\u904E\u5F80\u7D2F\u7A4D\u6B63\u5F0F\u958B\u82B1\u7D50\u679C\u7684\u6210\u5C31\u5E74\uFF01\u6975\u5229\u7C3D\u7D04\u3001\u5347\u9077\u3001\u8003\u8B49\u8207\u8CA1\u5BCC\u843D\u888B\u3002"
    }
  },
  {
    title: {
      en: "Kai (Destruction & Reset)",
      ja: "\u58CA\u306E\u5E74\uFF08\u8B66\u6212\u30FB\u30C7\u30C8\u30C3\u30AF\u30B9\u671F\uFF09",
      ko: "\uAD34(\u58CA)\uC758 \uD574 (\uC8FC\uC758 \xB7 \uC7AC\uD3B8/\uC815\uB9AC\uAE30)",
      zh: "\u58CA\u306E\u5E74\uFF08\u8B66\u6212\u30FB\u7834\u820A\u91CD\u7D44\uFF09"
    },
    tier: "caution",
    guide: {
      en: "Key caution year: avoid risky bets or vague deals; prune what no longer works.",
      ja: "\u5BBF\u66DC\u3067\u6700\u3082\u614E\u91CD\u3055\u304C\u6C42\u3081\u3089\u308C\u308B\u5237\u65B0\u306E\u5E74\u3067\u3059\u3002\u66D6\u6627\u306A\u5171\u540C\u4E8B\u696D\u3084\u885D\u52D5\u6295\u8CC7\u3092\u907F\u3051\u3001\u4E0D\u8981\u306A\u7FD2\u6163\u3092\u624B\u653E\u3059\u3068\u597D\u8EE2\u3057\u307E\u3059\u3002",
      ko: "\uC219\uC694\uC5D0\uC11C \uAC00\uC7A5 \uC2E0\uC911\uD574\uC57C \uD558\uB294 \uC7AC\uC815\uBE44 \uC2DC\uAE30\uC608\uC694. \uBD88\uBD84\uBA85\uD55C \uB3D9\uC5C5\uACFC \uBB34\uB9AC\uD55C \uD22C\uC790\uB97C \uD53C\uD558\uACE0 \uB0A1\uC740 \uC9D0\uC744 \uC815\uB9AC\uD558\uBA74 \uBC18\uB4F1\uD574\uC694.",
      zh: "\u5BBF\u66DC\u6700\u9700\u7559\u610F\u7684\u91CD\u7D44\u5E74\uFF1A\u56B4\u9632\u53E3\u982D\u5408\u5925\u7834\u5C40\u8207\u885D\u52D5\u6295\u8CC7\uFF0C\u9806\u52E2\u65B7\u6368\u96E2\u53CD\u800C\u91CD\u751F\u3002"
    }
  },
  {
    title: {
      en: "Y\u016B (Allies & Social Luck)",
      ja: "\u53CB\u306E\u5E74\uFF08\u4EBA\u8108\u30FB\u4EA4\u6D41\u904B\uFF09",
      ko: "\uC6B0(\u53CB)\uC758 \uD574 (\uC778\uB9E5 \xB7 \uADC0\uC778 \uAD50\uB958\uAE30)",
      zh: "\u53CB\u306E\u5E74\uFF08\u4EBA\u548C\u30FB\u4EBA\u8108\u8CB4\u4EBA\uFF09"
    },
    tier: "peak",
    guide: {
      en: "Magnet year for mentors, collaborations, community growth & warm encounters.",
      ja: "\u826F\u8CEA\u306A\u4EBA\u8108\u3068\u5354\u529B\u8005\u304C\u96C6\u307E\u308A\u3084\u3059\u3044\u5E74\u3067\u3059\u3002\u7570\u696D\u7A2E\u30B3\u30E9\u30DC\u3084\u30B3\u30DF\u30E5\u30CB\u30C6\u30A3\u3065\u304F\u308A\u3001\u65B0\u3057\u3044\u51FA\u4F1A\u3044\u304C\u904B\u3092\u5E83\u3052\u307E\u3059\u3002",
      ko: "\uC88B\uC740 \uC778\uB9E5\uACFC \uADC0\uC778\uC774 \uC790\uC5F0\uC2A4\uB7FD\uAC8C \uBAA8\uC5EC\uB4DC\uB294 \uD574\uC608\uC694. \uD611\uC5C5, \uCEE4\uBBA4\uB2C8\uD2F0 \uD655\uC7A5, \uC0C8\uB85C\uC6B4 \uB9CC\uB0A8\uC5D0\uC11C \uD070 \uB3C4\uC6C0\uC744 \uC5BB\uAE30 \uC88B\uC544\uC694.",
      zh: "\u8CB4\u4EBA\u8207\u512A\u8CEA\u4EBA\u8108\u6E67\u5165\u4E4B\u5E74\uFF0C\u9069\u5408\u8DE8\u754C\u806F\u76DF\u3001\u793E\u7FA4\u8B8A\u73FE\u8207\u62D3\u5BEC\u6200\u611B\u5708\u3002"
    }
  },
  {
    title: {
      en: "Shin (Closeness & Deep Trust)",
      ja: "\u89AA\u306E\u5E74\uFF08\u5927\u5409\u30FB\u611B\u60C5\u3068\u4FE1\u983C\uFF09",
      ko: "\uCE5C(\u89AA)\uC758 \uD574 (\uB300\uAE38 \xB7 \uC2E0\uB8B0\uC640 \uCE5C\uBC00\uAE30)",
      zh: "\u89AA\u306E\u5E74\uFF08\u5927\u5409\u30FB\u611B\u60C5\u3068\u4FE1\u983C\uFF09"
    },
    tier: "peak",
    guide: {
      en: "Golden year for deep partnerships, loyalty, marriage & trusted alliances.",
      ja: "\u611B\u60C5\u904B\u3068\u4FE1\u983C\u95A2\u4FC2\u304C\u8C4A\u304B\u306B\u5B9F\u308B\u6E29\u304B\u306A\u5927\u5409\u5E74\u3067\u3059\u3002\u7D50\u5A5A\u30FB\u9577\u671F\u63D0\u643A\u30FB\u5927\u5207\u306A\u4EBA\u3068\u306E\u7D46\u3092\u6DF1\u3081\u308B\u306E\u306B\u6700\u9069\u3067\u3059\u3002",
      ko: "\uC5F0\uC560\xB7\uACB0\uD63C\uACFC \uAE4A\uC740 \uC2E0\uB8B0 \uAE30\uBC18\uC758 \uD611\uB825\uC774 \uD48D\uC131\uD558\uAC8C \uC5F4\uB9AC\uB294 \uD669\uAE08\uAE30\uC608\uC694. \uC18C\uC911\uD55C \uC778\uC5F0\uACFC \uD55C \uB2E8\uACC4 \uB354 \uAC00\uAE4C\uC6CC\uC9C0\uAE30 \uC88B\uC544\uC694.",
      zh: "\u611F\u60C5\u5347\u6EAB\u3001\u9AD8\u4FE1\u4EFB\u5408\u4F5C\u8207\u8CC7\u6E90\u81EA\u52D5\u9760\u650F\u7684\u9EC3\u91D1\u6EAB\u67D4\u5E74\u3002"
    }
  },
  {
    title: {
      en: "Mei (Destiny Turning Point)",
      ja: "\u547D\u306E\u5E74\uFF08\u8EE2\u63DB\u30FB\u539F\u70B9\u56DE\u5E30\uFF09",
      ko: "\uBA85(\u547D)\uC758 \uD574 (\uC804\uD658\uC810 \xB7 \uC0C8 \uCD9C\uBC1C\uAE30)",
      zh: "\u547D\u306E\u5E74\uFF08\u8F49\u6298\u30FB\u56DE\u6B78\u521D\u5FC3\uFF09"
    },
    tier: "steady",
    guide: {
      en: "Major 9-year reset\u2014clarify your core direction for the decade ahead.",
      ja: "9\u5E74\u5468\u671F\u306E\u8D77\u70B9\u3068\u306A\u308B\u7BC0\u76EE\u3067\u3059\u3002\u6B21\u306E9\u5E74\u9593\u3067\u672C\u5F53\u306B\u6CE8\u529B\u3057\u305F\u3044\u4ED5\u4E8B\u3068\u4EBA\u751F\u306E\u8EF8\u3092\u898B\u5B9A\u3081\u308B\u306E\u306B\u3075\u3055\u308F\u3057\u3044\u5E74\u3067\u3059\u3002",
      ko: "9\uB144 \uC8FC\uAE30\uAC00 \uC0C8\uB85C \uC2DC\uC791\uB418\uB294 \uC804\uD658\uC810\uC774\uC5D0\uC694. \uC55E\uC73C\uB85C 9\uB144\uAC04 \uC9D1\uC911\uD560 \uCEE4\uB9AC\uC5B4\uC640 \uC0B6\uC758 \uC911\uC2EC\uCD95\uC744 \uCC28\uBD84\uD788 \uC7AC\uC124\uC815\uD574 \uBCF4\uC138\uC694.",
      zh: "\u4E5D\u5E74\u5FAA\u74B0\u7684\u65B0\u8D77\u9EDE\uFF0C\u9069\u5408\u91CD\u65B0\u6821\u6E96\u672A\u4F86\u4E5D\u5E74\u7684\u4E8B\u696D\u8207\u4EBA\u751F\u4E3B\u8EF8\u3002"
    }
  }
];
function calculateSukuyoChart(input, locale = "zh-hant") {
  const lunar = Solar2.fromYmd(input.year, input.month, input.day).getLunar();
  const lMonth = Math.abs(lunar.getMonth());
  const lDay = lunar.getDay();
  const startIdx = LUNAR_MONTH_START_IDX[(lMonth - 1) % 12];
  const mIdx = (startIdx + lDay - 1) % 27;
  const mansion = MANSIONS_27[mIdx];
  const pickAt = (offsets) => offsets.map((off) => {
    const m = MANSIONS_27[(mIdx + off) % 27];
    return locale === "ko" ? m.nameKo : m.name;
  });
  const allyMansions = pickAt([1, 26, 10, 17]);
  const karmicTrapMansions = pickAt([4, 23, 13, 14]);
  const workPartnerMansions = pickAt([2, 25, 11, 16]);
  const mansionLabel = locale === "ko" ? mansion.nameKo : mansion.name;
  const groupLabel = SUKUYO_GROUP_MAP[mansion.group] ? pickL(locale, SUKUYO_GROUP_MAP[mansion.group]) : mansion.group;
  const elementLabel = SUKUYO_EL_MAP[mansion.element] ? pickL(locale, SUKUYO_EL_MAP[mansion.element]) : mansion.element;
  const lunarLabel = pickL(locale, {
    en: `Lunar ${lMonth}/${lDay} (${lunar.toString()})`,
    ja: `\u65E7\u66A6${lMonth}\u6708${lDay}\u65E5`,
    ko: `\uC74C\uB825 ${lMonth}\uC6D4 ${lDay}\uC77C`,
    zh: lunar.toString()
  });
  const kw = pickL(locale, {
    en: mansion.keywordsEn,
    ja: mansion.keywordsJa,
    ko: mansion.keywordsKo,
    zh: mansion.keywordsZh
  });
  const careerText = pickL(locale, {
    en: mansion.careerEn,
    ja: mansion.careerJa,
    ko: mansion.careerKo,
    zh: mansion.careerZh
  });
  const loveText = pickL(locale, {
    en: mansion.loveEn,
    ja: mansion.loveJa,
    ko: mansion.loveKo,
    zh: mansion.loveZh
  });
  const traitCards = [
    {
      eyebrow: pickL(locale, {
        en: `${mansion.name} (${mansion.romaji}) \xB7 ${groupLabel}`,
        ja: `\u672C\u547D\u5BBF\u30FB${mansion.name}\uFF08${mansion.group}\u30FB${mansion.element}\uFF09`,
        ko: `\uBCF8\uBA85\uC218 \xB7 ${mansion.nameKo} (${groupLabel} \xB7 ${elementLabel})`,
        zh: `\u672C\u547D\u5BBF\u30FB${mansion.name}\uFF08${mansion.group}\u30FB${mansion.element}\uFF09`
      }),
      headline: pickL(locale, {
        en: `Core archetype: ${kw}`,
        ja: `\u751F\u307E\u308C\u6301\u3063\u305F\u672C\u8CEA\uFF1A${kw}`,
        ko: `\uD0C0\uACE0\uB09C \uD575\uC2EC \uAE30\uC9C8: ${kw}`,
        zh: `\u5929\u751F\u6C23\u8CEA\u5E95\u8272\uFF1A${kw}`
      }),
      body: pickL(locale, {
        en: `Derived from your exact lunar calendar date (${lunarLabel}). In Japanese Sukuyo, your mansion defines both personality magnetism and 27-way compatibility.`,
        ja: `${lunarLabel}\u306E\u6708\u306E\u4F4D\u7F6E\u304B\u3089\u5272\u308A\u51FA\u3055\u308C\u305F\u672C\u547D\u5BBF\u3067\u3059\u3002\u5BBF\u66DC\u5360\u661F\u8853\u306F\u6027\u683C\u306E\u6838\u3060\u3051\u3067\u306A\u304F\u3001\u4EBA\u9593\u95A2\u4FC2\u3067\u8AB0\u304C\u904B\u3092\u62BC\u3057\u4E0A\u3052\u3001\u8AB0\u306B\u6CE8\u610F\u3059\u3079\u304D\u304B\u3092\u9BAE\u660E\u306B\u6620\u3057\u51FA\u3057\u307E\u3059\u3002`,
        ko: `${lunarLabel} \uC74C\uB825 \uAE30\uC900\uC73C\uB85C \uC0B0\uCD9C\uB41C \uBCF8\uBA85 27\uC218\uC608\uC694. \uC219\uC694 \uC810\uC131\uC220\uC740 \uD0C0\uACE0\uB09C \uC131\uACA9\uBFD0 \uC544\uB2C8\uB77C \uC778\uAC04\uAD00\uACC4\uC5D0\uC11C \uB098\uB97C \uB3CB\uC6CC \uC8FC\uB294 \uADC0\uC778\uACFC \uC8FC\uC758\uD560 \uC778\uC5F0\uC744 \uC120\uBA85\uD558\uAC8C \uBCF4\uC5EC\uC918\uC694.`,
        zh: `\u4F9D\u8FB2\u66C6\uFF08${lunar.toString()}\uFF09\u7CBE\u7B97\u672C\u547D 27 \u5BBF\u3002\u65E5\u672C\u5BBF\u66DC\u5360\u661F\u8853\u6700\u64C5\u9577\u770B\u7A7F\u4EBA\u969B\u78C1\u5834\u8207\u300C\u8AB0\u65FA\u4F60\u3001\u8AB0\u8017\u4F60\u300D\u3002`
      })
    },
    {
      eyebrow: pickL(locale, {
        en: "Ei-Shin Soul Allies (\u6804\u89AA)",
        ja: "\u4E09\u4E5D\u306E\u79D8\u6CD5\u30FB\u6700\u9AD8\u306E\u76F8\u6027\u300C\u6804\u30FB\u89AA\u300D",
        ko: "\uC0BC\uAD6C\uBE44\uBC95 \xB7 \uCD5C\uACE0\uC758 \uADC0\uC778 \uAD81\uD569 '\uC601\uCE5C(\u6804\u89AA)'",
        zh: "\u4E09\u4E5D\u79D8\u6CD5\u30FB\u6700\u5F37\u65FA\u904B\u8CB4\u4EBA\u300C\u6804\u30FB\u89AA\u300D"
      }),
      headline: pickL(locale, {
        en: `Your highest-prosperity matches: ${allyMansions.join(" \xB7 ")}`,
        ja: `\u4E92\u3044\u306B\u7E41\u6804\u3057\u5FC3\u5730\u3088\u304F\u7D50\u3070\u308C\u308B\u5BBF\uFF1A${allyMansions.join("\u30FB")}`,
        ko: `\uD568\uAED8\uD560\uC218\uB85D \uBCF5\uC774 \uC313\uC774\uB294 \uCD5C\uACE0\uC758 \uAD81\uD569: ${allyMansions.join(", ")}`,
        zh: `\u6700\u80FD\u5E36\u8CA1\u53C8\u76F8\u8655\u8212\u670D\u7684\u5BBF\u66DC\uFF1A${allyMansions.join("\u3001")}`
      }),
      body: pickL(locale, {
        en: "Partners or co-founders in these mansions effortlessly multiply your wealth, peace of mind, and shared momentum.",
        ja: "\u300C\u6804\u30FB\u89AA\u300D\u306E\u76F8\u624B\u306F\u604B\u4EBA\u30FB\u914D\u5076\u8005\u3068\u3057\u3066\u3082\u4ED5\u4E8B\u4EF2\u9593\u3068\u3057\u3066\u3082\u76F8\u6027\u629C\u7FA4\u3002\u7121\u7406\u306A\u304F\u4FE1\u983C\u3068\u6210\u679C\u3092\u7A4D\u307F\u4E0A\u3052\u3089\u308C\u308B\u5BBF\u66DC\u5C48\u6307\u306E\u826F\u7E01\u3067\u3059\u3002",
        ko: "'\uC601\uCE5C' \uAD00\uACC4\uC758 \uC5F0\uC778\uC774\uB098 \uB3D9\uC5C5\uC790\uB294 \uC5B5\uC9C0\uB85C \uB9DE\uCD94\uC9C0 \uC54A\uC544\uB3C4 \uC11C\uB85C\uC758 \uC6B4\uACFC \uD3B8\uC548\uD568\uC744 \uD0A4\uC6CC \uC8FC\uB294 \uC219\uC694 \uCD5C\uACE0\uC758 \uAE38\uC5F0\uC774\uC5D0\uC694.",
        zh: "\u9047\u898B\u300C\u6804\u89AA\u300D\u95DC\u4FC2\u7684\u4F34\u4FB6\u3001\u5408\u5925\u4EBA\u6216\u4E0A\u53F8\uFF0C\u5F80\u5F80\u4E00\u62CD\u5373\u5408\u3001\u4E92\u76F8\u6210\u5C31\uFF0C\u662F\u5BBF\u66DC\u88E1\u516C\u8A8D\u7684\u9EC3\u91D1\u9577\u4E45\u7D44\u5408\u3002"
      })
    },
    {
      eyebrow: pickL(locale, {
        en: "An-Kai Karmic Warning (\u5B89\u58CA)",
        ja: "\u4E09\u4E5D\u306E\u79D8\u6CD5\u30FB\u5F37\u3044\u5F15\u529B\u3068\u6CE8\u610F\u306E\u300C\u5B89\u30FB\u58CA\u300D",
        ko: "\uC0BC\uAD6C\uBE44\uBC95 \xB7 \uAC15\uD55C \uB04C\uB9BC\uACFC \uC8FC\uC758\uAC00 \uD544\uC694\uD55C '\uC548\uAD34(\u5B89\u58CA)'",
        zh: "\u4E09\u4E5D\u79D8\u6CD5\u30FB\u9AD8\u5F35\u529B\u696D\u529B\u300C\u5B89\u30FB\u58CA\u300D"
      }),
      headline: pickL(locale, {
        en: `High-voltage attraction & trap: ${karmicTrapMansions.join(" \xB7 ")}`,
        ja: `\u5F37\u304F\u60F9\u304B\u308C\u5408\u3046\u4E00\u65B9\u3001\u8DDD\u96E2\u611F\u306B\u6CE8\u610F\u3057\u305F\u3044\u5BBF\uFF1A${karmicTrapMansions.join("\u30FB")}`,
        ko: `\uCCAB\uB208\uC5D0 \uAC15\uD558\uAC8C \uB04C\uB9AC\uC9C0\uB9CC \uACBD\uACC4\uC120\uC774 \uC911\uC694\uD55C \uC778\uC5F0: ${karmicTrapMansions.join(", ")}`,
        zh: `\u6700\u6613\u4E00\u898B\u937E\u60C5\u537B\u4E5F\u6700\u9700\u9632\u5167\u8017\uFF1A${karmicTrapMansions.join("\u3001")}`
      }),
      body: pickL(locale, {
        en: "Infamous in Japanese Sukuyo for instant obsession\u2014yet power imbalances erupt unless strict boundaries are kept.",
        ja: "\u5BBF\u66DC\u3067\u6700\u3082\u30C9\u30E9\u30DE\u30C1\u30C3\u30AF\u3068\u3055\u308C\u308B\u300C\u5B89\u30FB\u58CA\u300D\u306F\u5F37\u70C8\u306B\u60F9\u304B\u308C\u5408\u3044\u307E\u3059\u304C\u3001\u4E0A\u4E0B\u95A2\u4FC2\u3084\u4F9D\u5B58\u306B\u50BE\u304D\u3084\u3059\u3044\u305F\u3081\u3001\u5BFE\u7B49\u306A\u5883\u754C\u7DDA\u304C\u4E0D\u53EF\u6B20\u3067\u3059\u3002",
        ko: "\uC219\uC694\uC5D0\uC11C \uAC00\uC7A5 \uB4DC\uB77C\uB9C8\uD2F1\uD55C '\uC548\uAD34'\uB294 \uAC15\uB82C\uD55C \uB04C\uB9BC\uC774 \uC0DD\uAE30\uAE30 \uC27D\uC9C0\uB9CC, \uC8FC\uB3C4\uAD8C\uC774 \uD55C\uCABD\uC73C\uB85C \uC3E0\uB9AC\uBA74 \uC18C\uBAA8\uC804\uC774 \uB418\uBBC0\uB85C \uBA85\uD655\uD55C \uC120\uC744 \uC9C0\uD0A4\uB294 \uAC8C \uC911\uC694\uD574\uC694.",
        zh: "\u5BBF\u66DC\u6700\u5177\u8A71\u984C\u7684\u300C\u5B89\u58CA\u300D\u95DC\u4FC2\u5F80\u5F80\u5438\u5F15\u529B\u7206\u68DA\uFF0C\u4F46\u82E5\u7F3A\u4E4F\u908A\u754C\u8207\u5C0A\u91CD\uFF0C\u6975\u6613\u9677\u5165\u63A7\u5236\u8207\u53CD\u8986\u62C9\u626F\u3002"
      })
    }
  ];
  const annualCycle = [2026, 2027, 2028, 2029].map((yr) => {
    const slot = ANNUAL_9_CYCLE[(mIdx + yr) % 9];
    const relName = pickL(locale, slot.title);
    const shortRel = relName.split("\uFF08")[0].split(" (")[0];
    return {
      year: yr,
      relationName: relName,
      tier: slot.tier,
      curiosityHook: pickL(locale, {
        en: `${yr} enters "${relName}" \u2014 unlock exact career, wealth & relationship moves for your ${mansion.name}.`,
        ja: `${yr}\u5E74\u306F\u300C${shortRel}\u300D\u306B\u5165\u308A\u307E\u3059\u3002${mansion.name}\u306B\u3068\u3063\u3066\u653B\u3081\u308B\u5E74\u304B\u6574\u3048\u308B\u5E74\u304B\u3001\u5177\u4F53\u7684\u306A\u5BFE\u7B56\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
        ko: `${yr}\uB144\uC740 '${shortRel}' \uC8FC\uAE30\uC5D0 \uB4E4\uC5B4\uAC00\uC694. ${mansion.nameKo}\uC5D0\uAC8C \uB3C4\uC57D\uC758 \uD574\uC778\uC9C0 \uC218\uBE44\uC758 \uD574\uC778\uC9C0 \uC0C1\uC138 \uB300\uC751\uC744 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
        zh: `${yr} \u5E74\u6B65\u5165\u5BBF\u66DC\u300C${slot.title.zh.split("\uFF08")[0]}\u300D\u2014\u2014\u9019\u4E00\u5E74\u5C0D${mansion.name}\u4F86\u8AAA\u7A76\u7ADF\u662F\u5927\u7206\u767C\u9084\u662F\u8A72\u9632\u5B88\uFF1F\u89E3\u9396\u770B\u5B8C\u6574\u5C0D\u7B56`
      }),
      unlockedGuidance: pickL(locale, slot.guide)
    };
  });
  return {
    engineVersion: "solis-sukuyo-1.0.0 (lunar-typescript 27 Mansions + Sanku Method)",
    lunarLabel,
    mansion,
    mansionLabel,
    groupLabel,
    elementLabel,
    allyMansions,
    karmicTrapMansions,
    workPartnerMansions,
    traitCards,
    sankuHook: pickL(locale, {
      en: `Your ${mansion.name} carries distinct Ei-Shin allies (${allyMansions.slice(0, 2).join(", ")}) and high-voltage An-Kai traps (${karmicTrapMansions.slice(0, 2).join(", ")}) \u2014 unlock your complete career, love & 2026\u20132029 Sukuyo playbook.`,
      ja: `${mansion.name}\u306B\u306F\u6700\u9AD8\u306E\u8FFD\u3044\u98A8\u3068\u306A\u308B\u300C\u6804\u30FB\u89AA\uFF08${allyMansions.slice(0, 2).join("\u30FB")}\u306A\u3069\uFF09\u300D\u3068\u3001\u8DDD\u96E2\u611F\u304C\u9375\u306B\u306A\u308B\u300C\u5B89\u30FB\u58CA\uFF08${karmicTrapMansions.slice(0, 2).join("\u30FB")}\u306A\u3069\uFF09\u300D\u304C\u660E\u78BA\u306B\u5B58\u5728\u3057\u307E\u3059\u3002\u9069\u8077\u30FB\u604B\u611B\u50BE\u5411\u30682026\u301C2029\u5E74\u306E\u5BBF\u66DC\u904B\u6C17\u8A73\u7D30\u3092\u89E3\u653E\u3057\u3066\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002`,
      ko: `${mansion.nameKo}\uC5D0\uAC8C\uB294 \uBCF5\uC744 \uBD80\uB974\uB294 '\uC601\uCE5C(${allyMansions.slice(0, 2).join(", ")} \uB4F1)'\uACFC \uACBD\uACC4\uC120\uC774 \uC911\uC694\uD55C '\uC548\uAD34(${karmicTrapMansions.slice(0, 2).join(", ")} \uB4F1)'\uAC00 \uB69C\uB837\uD558\uAC8C \uAC08\uB824\uC694. \uC9C1\uC5C5\xB7\uC5F0\uC560 \uAC00\uC774\uB4DC\uC640 2026\u20132029 9\uB144 \uC8FC\uAE30\uB97C \uBAA8\uB450 \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
      zh: `\u300C${mansion.name}\u300D\u5929\u751F\u81EA\u5E36\u300C\u6804\u89AA\u65FA\u904B\u540D\u55AE\uFF08${allyMansions.slice(0, 2).join("\u3001")}\u7B49\uFF09\u300D\u8207\u300C\u5B89\u58CA\u696D\u529B\u8B66\u6212\u540D\u55AE\uFF08${karmicTrapMansions.slice(0, 2).join("\u3001")}\u7B49\uFF09\u300D\u2014\u2014\u89E3\u9396\u770B\u5B8C\u6574\u8077\u5834\u5B9A\u4F4D\u3001\u611B\u60C5\u653B\u7565\u8207 2026\u20132029 \u5BBF\u66DC\u6D41\u5E74\u5168\u89E3\u3002`
    }),
    sankuUnlocked: pickL(locale, {
      en: `Career edge: ${careerText}. Love edge: ${loveText}. Best co-founders/allies: ${allyMansions.join(", ")} (Ei-Shin) & ${workPartnerMansions.slice(0, 2).join(", ")} (Yu-Sui). Guard boundaries closely with ${karmicTrapMansions.join(", ")} (An-Kai).`,
      ja: `\u9069\u8077\u306E\u5F37\u307F\uFF1A${careerText}\u3002\u604B\u611B\u30FB\u7D50\u5A5A\u50BE\u5411\uFF1A${loveText}\u3002\u6700\u826F\u306E\u30D1\u30FC\u30C8\u30CA\u30FC\u30FB\u5354\u529B\u8005\u306F\u300C${allyMansions.join("\u30FB")}\uFF08\u6804\u30FB\u89AA\uFF09\u300D\u304A\u3088\u3073\u300C${workPartnerMansions.slice(0, 2).join("\u30FB")}\uFF08\u53CB\u30FB\u8870\uFF09\u300D\u3002\u300C${karmicTrapMansions.join("\u30FB")}\uFF08\u5B89\u30FB\u58CA\uFF09\u300D\u3068\u306F\u5BFE\u7B49\u306A\u30EB\u30FC\u30EB\u610F\u8B58\u3092\u4FDD\u3064\u3053\u3068\u3067\u826F\u3044\u95A2\u4FC2\u3092\u7BC9\u3051\u307E\u3059\u3002`,
      ko: `\uC9C1\uC5C5 \uAC15\uC810: ${careerText}. \uC5F0\uC560 \uC131\uD5A5: ${loveText}. \uCD5C\uACE0\uC758 \uD30C\uD2B8\uB108 \uBC0F \uB3D9\uC5C5 \uD6C4\uBCF4: ${allyMansions.join(", ")}(\uC601\uCE5C) \xB7 ${workPartnerMansions.slice(0, 2).join(", ")}(\uC6B0\uC1E0). ${karmicTrapMansions.join(", ")}(\uC548\uAD34)\uC640\uB294 \uC11C\uB85C\uC758 \uACBD\uACC4\uB97C \uBD84\uBA85\uD788 \uC9C0\uCF1C \uC8FC\uB294 \uD3B8\uC774 \uC88B\uC544\uC694.`,
      zh: `\u4E8B\u696D\u512A\u52E2\uFF1A${careerText}\u3002\u611F\u60C5\u6A21\u5F0F\uFF1A${loveText}\u3002\u9EC3\u91D1\u5408\u5925\uFF0F\u4F34\u4FB6\u9996\u9078\u300C${allyMansions.join("\u3001")}\uFF08\u6804\u89AA\uFF09\u300D\u8207\u300C${workPartnerMansions.slice(0, 2).join("\u3001")}\uFF08\u53CB\u8870\uFF09\u300D\uFF1B\u9047\u300C${karmicTrapMansions.join("\u3001")}\uFF08\u5B89\u58CA\uFF09\u300D\u52D9\u5FC5\u4FDD\u6301\u6E05\u9192\u908A\u754C\u3002`
    }),
    annualCycle
  };
}

// ../../src/lib/engines/compatibility.ts
var ELEMENT_ORDER = ["wood", "fire", "earth", "metal", "water"];
var SIX_HARMONY = /* @__PURE__ */ new Set(["\u5B50\u4E11", "\u4E11\u5B50", "\u5BC5\u4EA5", "\u4EA5\u5BC5", "\u536F\u620C", "\u620C\u536F", "\u8FB0\u9149", "\u9149\u8FB0", "\u5DF3\u7533", "\u7533\u5DF3", "\u5348\u672A", "\u672A\u5348"]);
var SIX_CLASH = /* @__PURE__ */ new Set(["\u5B50\u5348", "\u5348\u5B50", "\u4E11\u672A", "\u672A\u4E11", "\u5BC5\u7533", "\u7533\u5BC5", "\u536F\u9149", "\u9149\u536F", "\u8FB0\u620C", "\u620C\u8FB0", "\u5DF3\u4EA5", "\u4EA5\u5DF3"]);
var STEM_COMBINE = /* @__PURE__ */ new Set(["\u7532\u5DF1", "\u5DF1\u7532", "\u4E59\u5E9A", "\u5E9A\u4E59", "\u4E19\u8F9B", "\u8F9B\u4E19", "\u4E01\u58EC", "\u58EC\u4E01", "\u620A\u7678", "\u7678\u620A"]);
function elementHarmony(a, b) {
  const ia = ELEMENT_ORDER.indexOf(a);
  const ib = ELEMENT_ORDER.indexOf(b);
  const diff = (ib - ia + 5) % 5;
  if (diff === 1 || diff === 4) {
    return { score: 16, note: `Generating Five-Element flow (${a} \u2194 ${b})` };
  }
  if (diff === 0) {
    return { score: 10, note: `Parallel peer resonance (${a} + ${b})` };
  }
  return { score: 3, note: `Creative tension & growth polarity (${a} vs ${b})` };
}
function angularSeparation(lonA, lonB) {
  const diff = Math.abs(lonA - lonB);
  return diff > 180 ? 360 - diff : diff;
}
function findPlanet(chart, name) {
  return chart.planets.find((p) => p.body === name) ?? chart.planets[0];
}
function computeSynastryBonus(a, b) {
  let chemistry = 66;
  let communication = 66;
  let longTerm = 65;
  let friction = 58;
  const signals = [];
  const pairs = [
    { pA: "Venus", pB: "Mars", channel: "chemistry" },
    { pA: "Mars", pB: "Venus", channel: "chemistry" },
    { pA: "Sun", pB: "Moon", channel: "longTerm" },
    { pA: "Moon", pB: "Sun", channel: "longTerm" },
    { pA: "Moon", pB: "Moon", channel: "longTerm" },
    { pA: "Mercury", pB: "Mercury", channel: "communication" },
    { pA: "Venus", pB: "Venus", channel: "chemistry" },
    { pA: "Saturn", pB: "Sun", channel: "longTerm" }
  ];
  for (const pair of pairs) {
    const bodyA = findPlanet(a, pair.pA);
    const bodyB = findPlanet(b, pair.pB);
    const sep = angularSeparation(bodyA.longitude, bodyB.longitude);
    if (sep <= 8) {
      signals.push(`${pair.pA} conjunct ${pair.pB} (${sep.toFixed(1)}\xB0 orb)`);
      if (pair.channel === "chemistry") chemistry += 12;
      if (pair.channel === "communication") communication += 11;
      if (pair.channel === "longTerm") longTerm += 12;
    } else if (Math.abs(sep - 120) <= 6) {
      signals.push(`${pair.pA} trine ${pair.pB} (${Math.abs(sep - 120).toFixed(1)}\xB0 orb)`);
      if (pair.channel === "chemistry") chemistry += 9;
      if (pair.channel === "communication") communication += 10;
      if (pair.channel === "longTerm") longTerm += 10;
    } else if (Math.abs(sep - 60) <= 5) {
      signals.push(`${pair.pA} sextile ${pair.pB}`);
      communication += 6;
      longTerm += 6;
    } else if (Math.abs(sep - 90) <= 6 || Math.abs(sep - 180) <= 7) {
      const aspectName = Math.abs(sep - 90) <= 6 ? "square" : "opposition";
      signals.push(`${pair.pA} ${aspectName} ${pair.pB} (magnetic tension)`);
      chemistry += 4;
      friction += 11;
    }
  }
  return {
    chemistry: Math.min(96, Math.max(42, chemistry)),
    communication: Math.min(96, Math.max(42, communication)),
    longTerm: Math.min(96, Math.max(42, longTerm)),
    friction: Math.min(92, Math.max(35, friction)),
    signals: signals.slice(0, 6)
  };
}
function calculateCompatibilityFromCharts(baziA, astroA, baziB, astroB, lens = "couple") {
  const baziSignals = [];
  let baziScore = 64;
  const elFlow = elementHarmony(baziA.dayMaster.element, baziB.dayMaster.element);
  baziScore += elFlow.score;
  baziSignals.push(elFlow.note);
  const stemPair = `${baziA.dayMaster.stem}${baziB.dayMaster.stem}`;
  if (STEM_COMBINE.has(stemPair)) {
    baziScore += 14;
    baziSignals.push(`Rare Heavenly Stem Combination (${stemPair}) \u2014 strong innate pull`);
  }
  const branchPair = `${baziA.pillars[2].zhi}${baziB.pillars[2].zhi}`;
  if (SIX_HARMONY.has(branchPair)) {
    baziScore += 12;
    baziSignals.push(`Spouse Palace Six-Harmony (${branchPair}) \u2014 high domestic ease`);
  } else if (SIX_CLASH.has(branchPair)) {
    baziScore -= 9;
    baziSignals.push(`Spouse Palace Clash (${branchPair}) \u2014 requires conscious pacing & space`);
  }
  const syn = computeSynastryBonus(astroA, astroB);
  const longTerm = Math.min(96, Math.round((syn.longTerm + baziScore) / 2));
  const sync2027 = Math.min(95, Math.max(48, Math.round((syn.communication + longTerm) / 2) + (lens === "reunion" ? -3 : 4)));
  const overallScore = Math.min(
    97,
    Math.max(45, Math.round(syn.chemistry * 0.28 + syn.communication * 0.22 + longTerm * 0.32 + sync2027 * 0.18))
  );
  const archetypeTag = overallScore >= 85 ? "Magnetic Resonance \xB7 High-Synergy Pair" : overallScore >= 74 ? "Complementary Catalysts \xB7 High Growth Potential" : overallScore >= 64 ? "High-Spark Polarity \xB7 Pacing Matters" : "Karmic Mirror \xB7 Honest Boundaries Required";
  return {
    engineVersion: "solis-compat-1.0.0 (BaZi \xD7 Western Synastry Dual-Check)",
    lens,
    overallScore,
    archetypeTag,
    dimensions: [
      { key: "chemistry", label: "Chemistry", score: syn.chemistry },
      { key: "communication", label: "Communication", score: syn.communication },
      { key: "longTerm", label: "Long-Term Fit", score: longTerm },
      { key: "friction", label: "Growth Friction", score: syn.friction },
      { key: "sync2027", label: "2027 Timing Sync", score: sync2027 }
    ],
    baziSignals,
    synastrySignals: syn.signals.length > 0 ? syn.signals : ["Balanced cross-element Sun/Moon resonance"],
    personA: {
      dayMaster: baziA.dayMaster.stem,
      dayElement: baziA.dayMaster.element,
      sunSign: astroA.sunSign,
      moonSign: astroA.moonSign,
      venusSign: findPlanet(astroA, "Venus").sign
    },
    personB: {
      dayMaster: baziB.dayMaster.stem,
      dayElement: baziB.dayMaster.element,
      sunSign: astroB.sunSign,
      moonSign: astroB.moonSign,
      venusSign: findPlanet(astroB, "Venus").sign
    }
  };
}
function calculateCompatibility(personA, personB, lens = "couple") {
  const baziA = calculateBaZiChart(personA);
  const astroA = calculateWesternChart(personA);
  const baziB = calculateBaZiChart(personB);
  const astroB = calculateWesternChart(personB);
  return calculateCompatibilityFromCharts(baziA, astroA, baziB, astroB, lens);
}

// ../../src/lib/engines/life-kline.ts
import { Solar as Solar3 } from "lunar-typescript";
var ELEMENT_ORDER2 = ["wood", "fire", "earth", "metal", "water"];
var STEM_META = {
  \u7532: { el: "wood", polarity: "yang" },
  \u4E59: { el: "wood", polarity: "yin" },
  \u4E19: { el: "fire", polarity: "yang" },
  \u4E01: { el: "fire", polarity: "yin" },
  \u620A: { el: "earth", polarity: "yang" },
  \u5DF1: { el: "earth", polarity: "yin" },
  \u5E9A: { el: "metal", polarity: "yang" },
  \u8F9B: { el: "metal", polarity: "yin" },
  \u58EC: { el: "water", polarity: "yang" },
  \u7678: { el: "water", polarity: "yin" }
};
var BRANCH_EL = {
  \u5B50: "water",
  \u4E11: "earth",
  \u5BC5: "wood",
  \u536F: "wood",
  \u8FB0: "earth",
  \u5DF3: "fire",
  \u5348: "fire",
  \u672A: "earth",
  \u7533: "metal",
  \u9149: "metal",
  \u620C: "earth",
  \u4EA5: "water"
};
var CLASH_PAIRS = /* @__PURE__ */ new Set([
  "\u5B50\u5348",
  "\u5348\u5B50",
  "\u4E11\u672A",
  "\u672A\u4E11",
  "\u5BC5\u7533",
  "\u7533\u5BC5",
  "\u536F\u9149",
  "\u9149\u536F",
  "\u8FB0\u620C",
  "\u620C\u8FB0",
  "\u5DF3\u4EA5",
  "\u4EA5\u5DF3"
]);
var COMBINE_PAIRS = /* @__PURE__ */ new Set([
  "\u5B50\u4E11",
  "\u4E11\u5B50",
  "\u5BC5\u4EA5",
  "\u4EA5\u5BC5",
  "\u536F\u620C",
  "\u620C\u536F",
  "\u8FB0\u9149",
  "\u9149\u8FB0",
  "\u5DF3\u7533",
  "\u7533\u5DF3",
  "\u5348\u672A",
  "\u672A\u5348"
]);
function getTenGodName(dayEl, dayPol, targetGan) {
  const t = STEM_META[targetGan];
  if (!t) return "\u6D41\u5E74";
  const diff = (ELEMENT_ORDER2.indexOf(t.el) - ELEMENT_ORDER2.indexOf(dayEl) + 5) % 5;
  const samePol = t.polarity === dayPol;
  if (diff === 0) return samePol ? "\u6BD4\u80A9" : "\u52AB\u8CA1";
  if (diff === 1) return samePol ? "\u98DF\u795E" : "\u50B7\u5B98";
  if (diff === 2) return samePol ? "\u504F\u8CA1" : "\u6B63\u8CA1";
  if (diff === 3) return samePol ? "\u4E03\u6BBA" : "\u6B63\u5B98";
  return samePol ? "\u504F\u5370" : "\u6B63\u5370";
}
function relationScore(dayEl, targetEl) {
  const d = ELEMENT_ORDER2.indexOf(dayEl);
  const t = ELEMENT_ORDER2.indexOf(targetEl);
  const diff = (t - d + 5) % 5;
  if (diff === 2) return 14;
  if (diff === 4) return 11;
  if (diff === 1) return 8;
  if (diff === 0) return 4;
  return -7;
}
function calculateLifeKline(chart, currentYear = 2026) {
  const dayEl = chart.dayMaster.element;
  const dayPol = chart.dayMaster.polarity;
  const monthZhi = chart.pillars[1]?.zhi ?? "\u5BC5";
  const dayZhi = chart.pillars[2]?.zhi ?? "\u5B50";
  const favorableSet = new Set(chart.analysis?.favorableElements ?? []);
  const unfavorableSet = new Set(chart.analysis?.unfavorableElements ?? []);
  const favorableEl = chart.analysis?.favorableElements[0] ?? "water";
  const points = [];
  let prevScore = 62;
  for (let year = currentYear - 4; year <= currentYear + 5; year++) {
    const midYearSolar = Solar3.fromYmd(year, 6, 15);
    const ganZhi = midYearSolar.getLunar().getYearInGanZhiExact();
    const gan = ganZhi.charAt(0);
    const zhi = ganZhi.charAt(1);
    const ganEl = STEM_META[gan]?.el ?? "earth";
    const zhiEl = BRANCH_EL[zhi] ?? "earth";
    const tenGod = getTenGodName(dayEl, dayPol, gan);
    const activeDaYun = chart.luckPillars.find((lp) => lp.startYear <= year && lp.endYear >= year)?.ganZhi || chart.luckPillars[0]?.ganZhi || "";
    const triggers = [];
    let score = 62;
    score += relationScore(dayEl, ganEl);
    score += Math.round(relationScore(dayEl, zhiEl) * 0.7);
    if (favorableSet.has(ganEl) || favorableSet.has(zhiEl)) {
      score += 11;
      triggers.push("favorable_hit");
    } else if (unfavorableSet.has(ganEl) && unfavorableSet.has(zhiEl)) {
      score -= 8;
      triggers.push("unfavorable_pressure");
    }
    if (CLASH_PAIRS.has(`${dayZhi}${zhi}`)) {
      score -= 11;
      triggers.push("clash_day_branch");
    } else if (COMBINE_PAIRS.has(`${dayZhi}${zhi}`)) {
      score += 6;
      triggers.push("combine_day_branch");
    }
    if (CLASH_PAIRS.has(`${monthZhi}${zhi}`)) {
      score -= 6;
      triggers.push("clash_month_branch");
    } else if (COMBINE_PAIRS.has(`${monthZhi}${zhi}`)) {
      score += 5;
      triggers.push("combine_month_branch");
    }
    score = Math.max(38, Math.min(94, score));
    const delta = score - prevScore;
    prevScore = score;
    const signalType = score >= 76 ? "expansion" : score <= 54 ? "pivot" : "consolidation";
    points.push({
      year,
      ganZhi,
      tenGod,
      activeDaYun,
      triggers,
      score,
      delta,
      locked: year > currentYear,
      phase: year <= currentYear ? "past" : "future",
      signalType
    });
  }
  const futurePoints = points.filter((p) => p.phase === "future");
  const pastPoints = points.filter((p) => p.phase === "past");
  const peakFutureYear = futurePoints.reduce((best, cur) => cur.score > best.score ? cur : best, futurePoints[0]).year;
  const pastPivotYear = pastPoints.reduce((low, cur) => cur.score < low.score ? cur : low, pastPoints[0]).year;
  const wealthBase = Math.max(55, Math.min(89, 60 + Math.round((chart.fiveElements[favorableEl] + 15) * 0.6)));
  return {
    points,
    peakFutureYear,
    pastPivotYear,
    dimensionScores: {
      wealth: { score: wealthBase, locked: false },
      career: { score: Math.min(92, wealthBase + 8), locked: true },
      love: { score: Math.min(90, wealthBase + 3), locked: true },
      timing: { score: Math.min(94, wealthBase + 11), locked: true },
      wellbeing: { score: Math.min(88, wealthBase - 2), locked: true }
    }
  };
}

// ../../src/lib/engines/calibration.ts
var TWELVE_SHICHEN = [
  { range: "23:00\u201301:00", sampleHour: 0, labels: { en: "Zi Hour (23:00\u201301:00)", "zh-hans": "\u5B50\u65F6", "zh-hant": "\u5B50\u6642", ja: "\u5B50\u306E\u523B\uFF08\u5B50\u6642\uFF09", ko: "\uC790\uC2DC (\u5B50\u6642)" } },
  { range: "01:00\u201303:00", sampleHour: 2, labels: { en: "Chou Hour (01:00\u201303:00)", "zh-hans": "\u4E11\u65F6", "zh-hant": "\u4E11\u6642", ja: "\u4E11\u306E\u523B\uFF08\u4E11\u6642\uFF09", ko: "\uCD95\uC2DC (\u4E11\u6642)" } },
  { range: "03:00\u201305:00", sampleHour: 4, labels: { en: "Yin Hour (03:00\u201305:00)", "zh-hans": "\u5BC5\u65F6", "zh-hant": "\u5BC5\u6642", ja: "\u5BC5\u306E\u523B\uFF08\u5BC5\u6642\uFF09", ko: "\uC778\uC2DC (\u5BC5\u6642)" } },
  { range: "05:00\u201307:00", sampleHour: 6, labels: { en: "Mao Hour (05:00\u201307:00)", "zh-hans": "\u536F\u65F6", "zh-hant": "\u536F\u6642", ja: "\u536F\u306E\u523B\uFF08\u536F\u6642\uFF09", ko: "\uBB18\uC2DC (\u536F\u6642)" } },
  { range: "07:00\u201309:00", sampleHour: 8, labels: { en: "Chen Hour (07:00\u201309:00)", "zh-hans": "\u8FB0\u65F6", "zh-hant": "\u8FB0\u6642", ja: "\u8FB0\u306E\u523B\uFF08\u8FB0\u6642\uFF09", ko: "\uC9C4\uC2DC (\u8FB0\u6642)" } },
  { range: "09:00\u201311:00", sampleHour: 10, labels: { en: "Si Hour (09:00\u201311:00)", "zh-hans": "\u5DF3\u65F6", "zh-hant": "\u5DF3\u6642", ja: "\u5DF3\u306E\u523B\uFF08\u5DF3\u6642\uFF09", ko: "\uC0AC\uC2DC (\u5DF3\u6642)" } },
  { range: "11:00\u201313:00", sampleHour: 12, labels: { en: "Wu Hour (11:00\u201313:00)", "zh-hans": "\u5348\u65F6", "zh-hant": "\u5348\u6642", ja: "\u5348\u306E\u523B\uFF08\u5348\u6642\uFF09", ko: "\uC624\uC2DC (\u5348\u6642)" } },
  { range: "13:00\u201315:00", sampleHour: 14, labels: { en: "Wei Hour (13:00\u201315:00)", "zh-hans": "\u672A\u65F6", "zh-hant": "\u672A\u6642", ja: "\u672A\u306E\u523B\uFF08\u672A\u6642\uFF09", ko: "\uBBF8\uC2DC (\u672A\u6642)" } },
  { range: "15:00\u201317:00", sampleHour: 16, labels: { en: "Shen Hour (15:00\u201317:00)", "zh-hans": "\u7533\u65F6", "zh-hant": "\u7533\u6642", ja: "\u7533\u306E\u523B\uFF08\u7533\u6642\uFF09", ko: "\uC2E0\uC2DC (\u7533\u6642)" } },
  { range: "17:00\u201319:00", sampleHour: 18, labels: { en: "You Hour (17:00\u201319:00)", "zh-hans": "\u9149\u65F6", "zh-hant": "\u9149\u6642", ja: "\u9149\u306E\u523B\uFF08\u9149\u6642\uFF09", ko: "\uC720\uC2DC (\u9149\u6642)" } },
  { range: "19:00\u201321:00", sampleHour: 20, labels: { en: "Xu Hour (19:00\u201321:00)", "zh-hans": "\u620C\u65F6", "zh-hant": "\u620C\u6642", ja: "\u620C\u306E\u523B\uFF08\u620C\u6642\uFF09", ko: "\uC220\uC2DC (\u620C\u6642)" } },
  { range: "21:00\u201323:00", sampleHour: 22, labels: { en: "Hai Hour (21:00\u201323:00)", "zh-hans": "\u4EA5\u65F6", "zh-hant": "\u4EA5\u6642", ja: "\u4EA5\u306E\u523B\uFF08\u4EA5\u6642\uFF09", ko: "\uD574\uC2DC (\u4EA5\u6642)" } }
];
var SIGN_NAMES = {
  Aries: { en: "Aries", "zh-hans": "\u767D\u7F8A\u5EA7", "zh-hant": "\u7261\u7F8A\u5EA7", ja: "\u7261\u7F8A\u5EA7", ko: "\uC591\uC790\uB9AC" },
  Taurus: { en: "Taurus", "zh-hans": "\u91D1\u725B\u5EA7", "zh-hant": "\u91D1\u725B\u5EA7", ja: "\u7261\u725B\u5EA7", ko: "\uD669\uC18C\uC790\uB9AC" },
  Gemini: { en: "Gemini", "zh-hans": "\u53CC\u5B50\u5EA7", "zh-hant": "\u96D9\u5B50\u5EA7", ja: "\u53CC\u5B50\u5EA7", ko: "\uC30D\uB465\uC774\uC790\uB9AC" },
  Cancer: { en: "Cancer", "zh-hans": "\u5DE8\u87F9\u5EA7", "zh-hant": "\u5DE8\u87F9\u5EA7", ja: "\u87F9\u5EA7", ko: "\uAC8C\uC790\uB9AC" },
  Leo: { en: "Leo", "zh-hans": "\u72EE\u5B50\u5EA7", "zh-hant": "\u7345\u5B50\u5EA7", ja: "\u7345\u5B50\u5EA7", ko: "\uC0AC\uC790\uC790\uB9AC" },
  Virgo: { en: "Virgo", "zh-hans": "\u5904\u5973\u5EA7", "zh-hant": "\u8655\u5973\u5EA7", ja: "\u4E59\u5973\u5EA7", ko: "\uCC98\uB140\uC790\uB9AC" },
  Libra: { en: "Libra", "zh-hans": "\u5929\u79E4\u5EA7", "zh-hant": "\u5929\u79E4\u5EA7", ja: "\u5929\u79E4\u5EA7", ko: "\uCC9C\uCE6D\uC790\uB9AC" },
  Scorpio: { en: "Scorpio", "zh-hans": "\u5929\u874E\u5EA7", "zh-hant": "\u5929\u880D\u5EA7", ja: "\u880D\u5EA7", ko: "\uC804\uAC08\uC790\uB9AC" },
  Sagittarius: { en: "Sagittarius", "zh-hans": "\u5C04\u624B\u5EA7", "zh-hant": "\u5C04\u624B\u5EA7", ja: "\u5C04\u624B\u5EA7", ko: "\uC0AC\uC218\uC790\uB9AC" },
  Capricorn: { en: "Capricorn", "zh-hans": "\u6469\u7FAF\u5EA7", "zh-hant": "\u6469\u7FAF\u5EA7", ja: "\u5C71\u7F8A\u5EA7", ko: "\uC5FC\uC18C\uC790\uB9AC" },
  Aquarius: { en: "Aquarius", "zh-hans": "\u6C34\u74F6\u5EA7", "zh-hant": "\u6C34\u74F6\u5EA7", ja: "\u6C34\u74F6\u5EA7", ko: "\uBB3C\uBCD1\uC790\uB9AC" },
  Pisces: { en: "Pisces", "zh-hans": "\u53CC\u9C7C\u5EA7", "zh-hant": "\u96D9\u9B5A\u5EA7", ja: "\u9B5A\u5EA7", ko: "\uBB3C\uACE0\uAE30\uC790\uB9AC" }
};
function formatSign(sign, locale) {
  return SIGN_NAMES[sign]?.[locale] ?? sign;
}
function formatMatchNote(locale, kind, year, score, hourPillar, ascSign) {
  switch (locale) {
    case "zh-hans":
      if (kind === "breakthrough") return `${year} \u5E74\u6D41\u5E74\u80FD\u91CF\u504F\u65FA\uFF08${score} \u5206\uFF09\uFF0C\u4E0E\u4F60\u7684\u7A81\u7834\u8282\u70B9\u543B\u5408`;
      if (kind === "pressure") return `${year} \u5E74\u6D41\u5E74\u627F\u538B\u56DE\u843D\uFF08${score} \u5206\uFF09\uFF0C\u4E0E\u4F60\u7684\u8F6C\u6298\u538B\u529B\u5E74\u5BF9\u5E94`;
      if (kind === "relationship") return `${year} \u5E74\u5F15\u52A8\u65F6\u67F1\u4E0E\u592B\u59BB\u5BAB\u4E92\u52A8\u4FE1\u53F7`;
      return `\u65F6\u67F1 ${hourPillar} \xB7 \u4E0A\u5347${ascSign}`;
    case "zh-hant":
      if (kind === "breakthrough") return `${year} \u5E74\u6D41\u5E74\u80FD\u91CF\u504F\u65FA\uFF08${score} \u5206\uFF09\uFF0C\u8207\u4F60\u7684\u7A81\u7834\u7BC0\u9EDE\u543B\u5408`;
      if (kind === "pressure") return `${year} \u5E74\u6D41\u5E74\u627F\u58D3\u56DE\u843D\uFF08${score} \u5206\uFF09\uFF0C\u8207\u4F60\u7684\u8F49\u6298\u58D3\u529B\u5E74\u5C0D\u61C9`;
      if (kind === "relationship") return `${year} \u5E74\u5F15\u52D5\u6642\u67F1\u8207\u592B\u59BB\u5BAE\u4E92\u52D5\u8A0A\u865F`;
      return `\u6642\u67F1 ${hourPillar} \xB7 \u4E0A\u5347${ascSign}`;
    case "ja":
      if (kind === "breakthrough") return `${year} \u5E74\u306F\u4E0A\u6607\u30B9\u30B3\u30A2\uFF08${score} \u70B9\uFF09\u3068\u306A\u308A\u8EE2\u6A5F\u306E\u98DB\u8E8D\u3068\u4E00\u81F4`;
      if (kind === "pressure") return `${year} \u5E74\u306F\u8ABF\u6574\u30FB\u8CA0\u8377\u671F\uFF08${score} \u70B9\uFF09\u3068\u306A\u308A\u7BC0\u76EE\u306E\u5E74\u3068\u4E00\u81F4`;
      if (kind === "relationship") return `${year} \u5E74\u306F\u6642\u67F1\u30FB\u30D1\u30FC\u30C8\u30CA\u30FC\u5BAE\u306E\u9023\u52D5\u304C\u767A\u751F`;
      return `\u6642\u67F1 ${hourPillar} \u30FB \u30A2\u30BB\u30F3\u30C0\u30F3\u30C8 ${ascSign}`;
    case "ko":
      if (kind === "breakthrough") return `${year}\uB144 \uD655\uC7A5 \uD750\uB984(${score}\uC810)\uC774 \uC785\uB825\uD558\uC2E0 \uB3C4\uC57D \uC2DC\uAE30\uC640 \uC77C\uCE58`;
      if (kind === "pressure") return `${year}\uB144 \uC555\uBC15\xB7\uC804\uD658 \uD750\uB984(${score}\uC810)\uC774 \uC785\uB825\uD558\uC2E0 \uBD80\uB2F4 \uC2DC\uAE30\uC640 \uC77C\uCE58`;
      if (kind === "relationship") return `${year}\uB144 \uC2DC\uC8FC \uBC0F \uBC30\uC6B0\uC790\uAD81 \uACF5\uBA85 \uC2E0\uD638 \uD65C\uC131\uD654`;
      return `\uC2DC\uC8FC ${hourPillar} \xB7 \uC0C1\uC2B9\uAD81 ${ascSign}`;
    default:
      if (kind === "breakthrough") return `${year} aligns with expansion score (${score})`;
      if (kind === "pressure") return `${year} aligns with pivot/pressure dip (${score})`;
      if (kind === "relationship") return `${year} activates Hour/Spouse resonance`;
      return `Hour Pillar ${hourPillar} \xB7 Ascendant ${ascSign}`;
  }
}
function calibrateBirthTime(baseInput, events, locale = "en") {
  const candidates = TWELVE_SHICHEN.map((sc) => {
    const fullInput = {
      ...baseInput,
      hour: sc.sampleHour,
      minute: 0
    };
    const bazi = calculateBaZiChart(fullInput);
    const astro2 = calculateWesternChart(fullInput);
    const kline = calculateLifeKline(bazi, 2026);
    const ascLabel = formatSign(astro2.ascendantSign, locale);
    let score = 55;
    const matchedNotes = [];
    for (const ev of events) {
      const pt = kline.points.find((p) => p.year === ev.year);
      if (pt) {
        if (ev.type === "breakthrough" && pt.score >= 70) {
          score += 14;
          matchedNotes.push(
            formatMatchNote(locale, "breakthrough", ev.year, pt.score, bazi.pillars[3].ganZhi, ascLabel)
          );
        } else if (ev.type === "pressure" && pt.score <= 62) {
          score += 14;
          matchedNotes.push(
            formatMatchNote(locale, "pressure", ev.year, pt.score, bazi.pillars[3].ganZhi, ascLabel)
          );
        } else if (ev.type === "relationship") {
          score += 8;
          matchedNotes.push(
            formatMatchNote(locale, "relationship", ev.year, pt.score, bazi.pillars[3].ganZhi, ascLabel)
          );
        }
      }
      if (bazi.pillars[3].tenGod.includes("\u8CA1") || bazi.pillars[3].tenGod.includes("\u5B98")) {
        score += 3;
      }
    }
    return {
      shichenLabel: sc.labels[locale] ?? sc.labels.en,
      timeRange: sc.range,
      sampleHour: sc.sampleHour,
      hourPillar: bazi.pillars[3].ganZhi,
      ascendantSign: ascLabel,
      confidenceScore: Math.min(96, Math.max(40, score)),
      matchedNotes: matchedNotes.length > 0 ? matchedNotes : [formatMatchNote(locale, "fallback", 0, 0, bazi.pillars[3].ganZhi, ascLabel)]
    };
  });
  return candidates.sort((a, b) => b.confidenceScore - a.confidenceScore);
}

// ../../src/lib/engines/bzti-fandom-palmistry.ts
var BZTI_TABLE = {
  YOWA: {
    zh: "\u70C8\u967D\u7834\u5C40\u5B98",
    en: "Solar Trailblazer",
    ja: "\u70C8\u967D\u30D1\u30A4\u30AA\u30CB\u30A2\u578B",
    ko: "\uD0DC\uC591 \uAC1C\uCC99\uC790\uD615",
    taglineZh: "\u5929\u751F\u81EA\u5E36\u958B\u8352\u5F15\u64CE\uFF0C\u8D8A\u662F\u6DF7\u6C8C\u8CFD\u9053\u8D8A\u80FD\u6436\u4E0B\u5B9A\u50F9\u6B0A\u3002",
    taglineEn: "Built to open new markets where others hesitate; thrives on high-stakes ownership.",
    taglineJa: "\u672A\u958B\u62D3\u306E\u9818\u57DF\u307B\u3069\u771F\u4FA1\u3092\u767A\u63EE\u3059\u308B\u5148\u99C6\u8005\u3002\u5909\u5316\u306E\u6CE2\u3092\u81EA\u3089\u5207\u308A\u62D3\u304D\u3001\u4E3B\u5C0E\u6A29\u3092\u63E1\u308A\u307E\u3059\u3002",
    taglineKo: "\uC544\uBB34\uB3C4 \uAC00\uC9C0 \uC54A\uC740 \uD310\uC77C\uC218\uB85D \uC9C4\uAC00\uAC00 \uB4DC\uB7EC\uB098\uB294 \uAC1C\uCC99\uC790\uC608\uC694. \uD63C\uB3C8 \uC18D\uC5D0\uC11C \uC8FC\uB3C4\uAD8C\uC744 \uAC00\uC7A5 \uBA3C\uC800 \uC7A1\uC544\uC694.",
    strengthsZh: ["\u76F4\u89BA\u5224\u65B7\u6975\u5FEB\uFF0C\u6562\u5728\u5171\u8B58\u524D\u4E0B\u6CE8", "\u5929\u7136\u865F\u53EC\u529B\u5F37\uFF0C\u80FD\u5FEB\u901F\u805A\u650F\u8CC7\u6E90", "\u8B8A\u73FE\u55C5\u89BA\u654F\u92B3\uFF0C\u64C5\u9577\u628A\u60F3\u6CD5\u505A\u6210\u73FE\u91D1\u6D41"],
    strengthsEn: ["Decisive under uncertainty", "Natural founder magnetism", "Sharp monetization instinct"],
    strengthsJa: ["\u4E0D\u78BA\u5B9F\u306A\u72B6\u6CC1\u3067\u3082\u8FF7\u308F\u305A\u6C7A\u65AD\u3067\u304D\u308B\u7A81\u7834\u529B", "\u4EBA\u3068\u8CC7\u6E90\u3092\u60F9\u304D\u3064\u3051\u308B\u751F\u6765\u306E\u63A8\u9032\u529B", "\u30A2\u30A4\u30C7\u30A2\u3092\u7D20\u65E9\u304F\u53CE\u76CA\u5316\u3059\u308B\u92ED\u3044\u5546\u624D"],
    strengthsKo: ["\uBD88\uD655\uC2E4\uD55C \uC0C1\uD669\uC5D0\uC11C\uB3C4 \uBE60\uB974\uAC8C \uACB0\uB2E8\uD558\uB294 \uB3CC\uD30C\uB825", "\uC0AC\uB78C\uACFC \uC790\uC6D0\uC744 \uC790\uC5F0\uC2A4\uB7FD\uAC8C \uBAA8\uC73C\uB294 \uB9AC\uB354\uC2ED", "\uC544\uC774\uB514\uC5B4\uB97C \uBE60\uB974\uAC8C \uC218\uC775\uC73C\uB85C \uC5F0\uACB0\uD558\uB294 \uAC10\uAC01"],
    blindSpotZh: "\u5BB9\u6613\u56E0\u7BC0\u594F\u904E\u5FEB\u5FFD\u7565\u7D30\u7BC0\u6536\u53E3\uFF0C\u5728 2027 \u4F0F\u541F\u6708\u9700\u9632\u885D\u52D5\u7C3D\u7D04\u3002",
    blindSpotEn: "Speed can outrun due diligence\u2014pause before signing binding deals during volatile transits.",
    blindSpotJa: "\u30B9\u30D4\u30FC\u30C9\u304C\u5148\u884C\u3057\u3066\u7D30\u90E8\u306E\u8A70\u3081\u304C\u7518\u304F\u306A\u308A\u304C\u3061\u3067\u3059\u3002\u5927\u304D\u306A\u5951\u7D04\u524D\u306B\u306F\u4E00\u547C\u5438\u7F6E\u304F\u7FD2\u6163\u3092\u3002",
    blindSpotKo: "\uC18D\uB3C4\uAC00 \uC55E\uC11C \uB514\uD14C\uC77C \uB9C8\uBB34\uB9AC\uB97C \uB193\uCE58\uAE30 \uC26C\uC6CC\uC694. \uC911\uC694\uD55C \uACC4\uC57D \uC804\uC5D0\uB294 \uD55C \uBC15\uC790 \uC26C\uBA70 \uC810\uAC80\uD558\uC138\uC694.",
    ideal: ["IRSA", "IRWS"],
    clash: "YORS"
  },
  YOWS: {
    zh: "\u7A69\u9F0E\u638C\u8CA1\u5E25",
    en: "Sovereign Builder",
    ja: "\u5805\u5B9F\u30D3\u30EB\u30C0\u30FC\u578B",
    ko: "\uB4E0\uB4E0\uD55C \uC790\uC0B0 \uC124\uACC4\uC790\uD615",
    taglineZh: "\u967D\u525B\u6709\u5EA6\u3001\u91CD\u7D50\u69CB\u8207\u8CC7\u7522\u8907\u5229\uFF0C\u8D8A\u5F80\u4E2D\u5E74\u8EAB\u50F9\u8D8A\u539A\u3002",
    taglineEn: "Structured, disciplined, and built for compounding wealth and authority over decades.",
    taglineJa: "\u78BA\u304B\u306A\u69CB\u9020\u3068\u9577\u671F\u8907\u5229\u3067\u5BCC\u3068\u4FE1\u983C\u3092\u7A4D\u307F\u4E0A\u3052\u308B\u7D71\u7387\u8005\u3002\u5E74\u9F62\u3092\u91CD\u306D\u308B\u307B\u3069\u5B58\u5728\u611F\u304C\u5897\u3057\u307E\u3059\u3002",
    taglineKo: "\uB2E8\uB2E8\uD55C \uAD6C\uC870\uC640 \uC7A5\uAE30 \uBCF5\uB9AC\uB85C \uBD80\uC640 \uC2E0\uB8B0\uB97C \uC313\uC544\uAC00\uB294 \uD0C0\uC785\uC774\uC5D0\uC694. \uC2DC\uAC04\uC774 \uAC08\uC218\uB85D \uBAB8\uAC12\uC774 \uB192\uC544\uC838\uC694.",
    strengthsZh: ["\u5C0D\u8CC7\u6E90\u914D\u7F6E\u6975\u5EA6\u7406\u6027\uFF0C\u5C11\u72AF\u4F4E\u7D1A\u932F", "\u9577\u671F\u4E3B\u7FA9\u5B9A\u529B\u5F37\uFF0C\u80FD\u625B\u4F4F\u9031\u671F\u4F4E\u8C37", "\u4FE1\u7528\u80CC\u66F8\u6975\u9AD8\uFF0C\u5229\u5408\u5925\u8207\u5927\u578B\u638C\u5C40"],
    strengthsEn: ["Disciplined capital allocator", "Cycle-resistant stamina", "High-trust leadership"],
    strengthsJa: ["\u8CC7\u6E90\u914D\u5206\u3068\u30EA\u30B9\u30AF\u7BA1\u7406\u306B\u512A\u308C\u305F\u51B7\u9759\u306A\u5224\u65AD\u529B", "\u666F\u6C17\u306E\u6CE2\u306B\u63FA\u308B\u304C\u306A\u3044\u9577\u671F\u7684\u306A\u6301\u4E45\u529B", "\u5927\u578B\u6848\u4EF6\u3084\u5171\u540C\u7D4C\u55B6\u3092\u4EFB\u3055\u308C\u308B\u539A\u3044\u4FE1\u983C\u611F"],
    strengthsKo: ["\uC790\uC6D0 \uBC30\uBD84\uACFC \uB9AC\uC2A4\uD06C \uAD00\uB9AC\uC5D0 \uAC15\uD55C \uC774\uC131\uC801 \uD310\uB2E8", "\uCE68\uCCB4\uAE30\uC5D0\uB3C4 \uD754\uB4E4\uB9AC\uC9C0 \uC54A\uB294 \uC7A5\uAE30 \uC9C0\uC18D\uB825", "\uB3D9\uC5C5\uACFC \uD070 \uD310\uC744 \uB9E1\uAE38 \uC218 \uC788\uB294 \uB192\uC740 \uC2E0\uC6A9\uB3C4"],
    blindSpotZh: "\u6709\u6642\u904E\u5EA6\u4FDD\u5B88\u932F\u904E\u7A97\u53E3\u7D05\u5229\uFF0C\u611F\u60C5\u88E1\u5BB9\u6613\u7528\u300C\u89E3\u6C7A\u554F\u984C\u300D\u4EE3\u66FF\u60C5\u7DD2\u5171\u9CF4\u3002",
    blindSpotEn: "Over-caution can delay breakouts; in love, don't replace warmth with problem-solving.",
    blindSpotJa: "\u614E\u91CD\u3059\u304E\u3066\u597D\u6A5F\u3092\u9003\u3059\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002\u604B\u611B\u3067\u306F\u6B63\u8AD6\u3088\u308A\u5171\u611F\u3092\u5148\u306B\u4F1D\u3048\u308B\u306E\u304C\u9375\u3067\u3059\u3002",
    blindSpotKo: "\uC9C0\uB098\uCE5C \uC2E0\uC911\uD568\uC73C\uB85C \uD0C0\uC774\uBC0D\uC744 \uB193\uCE60 \uB54C\uAC00 \uC788\uC5B4\uC694. \uC5F0\uC560\uC5D0\uC120 \uD574\uACB0\uCC45\uBCF4\uB2E4 \uAC10\uC815 \uACF5\uAC10\uC744 \uBA3C\uC800 \uAC74\uB124\uBCF4\uC138\uC694.",
    ideal: ["IOWA", "IRWA"],
    clash: "IORS"
  },
  YORA: {
    zh: "\u661F\u706B\u898F\u5247\u5E2B",
    en: "Catalyst Commander",
    ja: "\u661F\u706B\u30B3\u30DE\u30F3\u30C0\u30FC\u578B",
    ko: "\uBD88\uAF43 \uC9C0\uD718\uAD00\uD615",
    taglineZh: "\u7528\u539F\u5247\u8207\u884C\u52D5\u6539\u5BEB\u904A\u6232\u898F\u5247\uFF0C\u81EA\u5E36\u9AD8\u968E\u6B0A\u5A01\u78C1\u5834\u3002",
    taglineEn: "Rewrites systems with visible authority and relentless forward momentum.",
    taglineJa: "\u63FA\u308B\u304C\u306A\u3044\u57FA\u6E96\u3068\u5B9F\u884C\u529B\u3067\u4ED5\u7D44\u307F\u3092\u5237\u65B0\u3059\u308B\u53F8\u4EE4\u5854\u3002\u5371\u6A5F\u306E\u5834\u9762\u307B\u3069\u983C\u3089\u308C\u307E\u3059\u3002",
    taglineKo: "\uBD84\uBA85\uD55C \uC6D0\uCE59\uACFC \uC2E4\uD589\uB825\uC73C\uB85C \uD310\uC758 \uADDC\uCE59\uC744 \uC0C8\uB85C \uC4F0\uB294 \uC9C0\uD718\uAD00\uC774\uC5D0\uC694. \uC704\uAE30\uC77C\uC218\uB85D \uC874\uC7AC\uAC10\uC774 \uCEE4\uC838\uC694.",
    strengthsZh: ["\u6297\u58D3\u6975\u5F37\uFF0C\u5371\u6A5F\u73FE\u5834\u53CD\u800C\u6700\u51B7\u975C", "\u6A19\u6E96\u6E05\u6670\uFF0C\u64C5\u9577\u5E36\u968A\u6253\u786C\u4ED7", "\u6975\u5177\u516C\u4FE1\u529B\u8207\u54C1\u724C\u8AAA\u670D\u529B"],
    strengthsEn: ["Calm under high pressure", "Clear operational standards", "High executive presence"],
    strengthsJa: ["\u91CD\u5727\u306E\u4E2D\u3067\u3082\u51B7\u9759\u3055\u3092\u5931\u308F\u306A\u3044\u5F37\u976D\u3055", "\u660E\u78BA\u306A\u57FA\u6E96\u3067\u30C1\u30FC\u30E0\u3092\u7387\u3044\u308B\u7D71\u7387\u529B", "\u8A00\u8449\u306B\u91CD\u307F\u304C\u3042\u308A\u9AD8\u3044\u8AAC\u5F97\u529B\u3092\u767A\u63EE"],
    strengthsKo: ["\uC555\uBC15\uC774 \uD074\uC218\uB85D \uCC28\uBD84\uD574\uC9C0\uB294 \uAC15\uD55C \uBA58\uD0C8", "\uBA85\uD655\uD55C \uAE30\uC900\uC73C\uB85C \uD300\uC744 \uC774\uB044\uB294 \uD1B5\uC194\uB825", "\uB9D0\uC5D0 \uBB34\uAC8C\uAC10\uC774 \uC2E4\uB9AC\uB294 \uB192\uC740 \uC124\uB4DD\uB825"],
    blindSpotZh: "\u5BB9\u6613\u628A\u81EA\u5DF1\u903C\u5230\u904E\u52DE\u908A\u7DE3\uFF0C\u9700\u8981\u5B78\u6703\u6388\u6B0A\u800C\u4E0D\u662F\u4E8B\u5FC5\u8EAC\u89AA\u3002",
    blindSpotEn: "Prone to burnout from carrying everything solo; delegate before bandwidth snaps.",
    blindSpotJa: "\u3059\u3079\u3066\u3092\u81EA\u5206\u3067\u80CC\u8CA0\u3044\u8FBC\u307F\u6D88\u8017\u3057\u304C\u3061\u3067\u3059\u3002\u65E9\u3044\u6BB5\u968E\u3067\u4FE1\u983C\u3057\u3066\u4EFB\u305B\u308B\u4ED5\u7D44\u307F\u3065\u304F\u308A\u3092\u3002",
    blindSpotKo: "\uBAA8\uB4E0 \uC77C\uC744 \uD63C\uC790 \uB5A0\uC548\uB2E4 \uC9C0\uCE58\uAE30 \uC26C\uC6CC\uC694. \uBC88\uC544\uC6C3\uC774 \uC624\uAE30 \uC804\uC5D0 \uAD8C\uD55C\uC744 \uB098\uB204\uB294 \uC5F0\uC2B5\uC774 \uD544\uC694\uD574\uC694.",
    ideal: ["IOWS", "IRWS"],
    clash: "IOWA"
  },
  YORS: {
    zh: "\u9752\u677E\u5B9A\u76E4\u624B",
    en: "Citadel Architect",
    ja: "\u9752\u677E\u30A2\u30FC\u30AD\u30C6\u30AF\u30C8\u578B",
    ko: "\uC18C\uB098\uBB34 \uC911\uC2EC\uCD95\uD615",
    taglineZh: "\u4EE5\u6B63\u5B98\u6B63\u5370\u7ACB\u8EAB\uFF0C\u5728\u95DC\u9375\u7D44\u7E54\u8207\u9577\u7DDA\u8CFD\u9053\u88E1\u7A69\u5750\u4E2D\u8ECD\u3002",
    taglineEn: "Anchors institutions and high-trust teams with durable long-horizon clarity.",
    taglineJa: "\u6B63\u7D71\u6D3E\u306E\u898F\u5F8B\u3068\u5148\u898B\u6027\u3067\u7D44\u7E54\u306E\u4E2D\u6838\u3092\u652F\u3048\u308B\u8A2D\u8A08\u8005\u3002\u9577\u3044\u30B9\u30D1\u30F3\u3067\u78BA\u5B9F\u306A\u6210\u679C\u3092\u7BC9\u304D\u307E\u3059\u3002",
    taglineKo: "\uC815\uC11D\uC801\uC778 \uCCB4\uACC4\uC640 \uAE34 \uC548\uBAA9\uC73C\uB85C \uC870\uC9C1\uC758 \uC911\uC2EC\uC744 \uC7A1\uB294 \uC124\uACC4\uC790\uC608\uC694. \uD754\uB4E4\uB9BC \uC5C6\uC774 \uCEE4\uB9AC\uC5B4\uB97C \uD0A4\uC6CC\uAC00\uC694.",
    strengthsZh: ["\u6975\u5F37\u7684\u9AD4\u7CFB\u642D\u5EFA\u8207\u98A8\u63A7\u80FD\u529B", "\u8CB4\u4EBA\u7DE3\u539A\uFF0C\u6613\u7372\u9AD8\u5C64\u8207\u524D\u8F29\u63D0\u651C", "\u9032\u9000\u6709\u64DA\uFF0C\u9BAE\u5C11\u5927\u8D77\u5927\u843D"],
    strengthsEn: ["Systemic risk mastery", "Strong mentor & patron alignment", "Steady multi-year trajectory"],
    strengthsJa: ["\u5805\u7262\u306A\u4F53\u5236\u8A2D\u8A08\u3068\u30EA\u30B9\u30AF\u7D71\u5236\u529B", "\u76EE\u4E0A\u3084\u8981\u4EBA\u304B\u3089\u306E\u5F15\u304D\u7ACB\u3066\u306B\u6075\u307E\u308C\u308B\u904B\u6C17", "\u5927\u5D29\u308C\u305B\u305A\u53F3\u80A9\u4E0A\u304C\u308A\u306B\u4F38\u3073\u308B\u5B89\u5B9A\u8ECC\u9053"],
    strengthsKo: ["\uD0C4\uD0C4\uD55C \uC2DC\uC2A4\uD15C \uAD6C\uCD95\uACFC \uB9AC\uC2A4\uD06C \uD1B5\uC81C\uB825", "\uC717\uC0AC\uB78C\uACFC \uBA58\uD1A0\uC758 \uC2E0\uB8B0\uB97C \uC5BB\uB294 \uADC0\uC778\uC6B4", "\uD070 \uAE30\uBCF5 \uC5C6\uC774 \uAFB8\uC900\uD788 \uC131\uC7A5\uD558\uB294 \uC548\uC815\uAC10"],
    blindSpotZh: "\u9047\u5230\u975E\u7DDA\u6027\u8DE8\u754C\u6A5F\u6703\u6642\u5BB9\u6613\u7336\u8C6B\uFF0C2027 \u9700\u4E3B\u52D5\u6253\u7834\u8212\u9069\u5708\u3002",
    blindSpotEn: "Can hesitate when nonlinear leaps appear; step outside the playbook in 2027.",
    blindSpotJa: "\u524D\u4F8B\u306E\u306A\u3044\u6311\u6226\u306B\u306F\u614E\u91CD\u306B\u306A\u308A\u304C\u3061\u3067\u3059\u30022027\u5E74\u306F\u5B89\u5168\u306A\u67A0\u3092\u4E00\u6B69\u98DB\u3073\u51FA\u3059\u52C7\u6C17\u304C\u9375\u306B\u3002",
    blindSpotKo: "\uC804\uB840 \uC5C6\uB294 \uB3C4\uC57D \uAE30\uD68C \uC55E\uC5D0\uC11C \uB9DD\uC124\uC77C \uC218 \uC788\uC5B4\uC694. 2027\uB144\uC5D0\uB294 \uC775\uC219\uD55C \uD2C0 \uBC16\uC73C\uB85C \uD55C \uAC78\uC74C \uB098\uC11C\uBCF4\uC138\uC694.",
    ideal: ["IOWA", "YOWA"],
    clash: "YOWA"
  },
  YRWA: {
    zh: "\u9010\u98A8\u5275\u8B8A\u5BB6",
    en: "Kinetic Strategist",
    ja: "\u75BE\u98A8\u30B9\u30C8\u30E9\u30C6\u30B8\u30B9\u30C8\u578B",
    ko: "\uBC14\uB78C \uC804\uB7B5\uAC00\uD615",
    taglineZh: "\u8F38\u5165\u6DF1\u3001\u51FA\u624B\u5FEB\uFF0C\u6700\u64C5\u9577\u628A\u77E5\u8B58\u8207\u4EBA\u8108\u8F49\u5316\u70BA\u65B0\u5546\u6A5F\u3002",
    taglineEn: "Absorbs complex frameworks rapidly and converts insight into agile revenue.",
    taglineJa: "\u6DF1\u3044\u30A4\u30F3\u30D7\u30C3\u30C8\u3068\u8EFD\u5FEB\u306A\u5B9F\u884C\u529B\u3092\u4F75\u305B\u6301\u3064\u6226\u7565\u5BB6\u3002\u77E5\u8B58\u3068\u4EBA\u8108\u3092\u81EA\u5728\u306B\u5546\u6A5F\u3078\u5909\u3048\u307E\u3059\u3002",
    taglineKo: "\uAE4A\uAC8C \uD761\uC218\uD558\uACE0 \uBE60\uB974\uAC8C \uC2E4\uD589\uD558\uB294 \uC804\uB7B5\uAC00\uC608\uC694. \uC9C0\uC2DD\uACFC \uC778\uB9E5\uC744 \uC0C8\uB85C\uC6B4 \uC218\uC775 \uBAA8\uB378\uB85C \uC798 \uC5F0\uACB0\uD574\uC694.",
    strengthsZh: ["\u5B78\u7FD2\u8207\u8DE8\u754C\u9077\u79FB\u80FD\u529B\u6975\u5F37", "\u540C\u6642\u64C1\u6709\u5167\u5BB9\u6DF1\u5EA6\u8207\u5546\u696D\u55C5\u89BA", "\u6975\u64C5\u9577\u6253\u9020\u500B\u4EBA IP \u8207\u8F15\u8CC7\u7522\u526F\u696D"],
    strengthsEn: ["Rapid cross-domain synthesis", "Rare blend of depth and commercial edge", "High personal-brand leverage"],
    strengthsJa: ["\u7570\u5206\u91CE\u306E\u77E5\u898B\u3092\u7D20\u65E9\u304F\u7D71\u5408\u3059\u308B\u5B66\u7FD2\u529B", "\u5C02\u9580\u7684\u306A\u6DF1\u307F\u3068\u5546\u696D\u30BB\u30F3\u30B9\u306E\u5E0C\u5C11\u306A\u4E21\u7ACB", "\u500B\u4EBA\u30D6\u30E9\u30F3\u30C9\u3084\u8EFD\u3084\u304B\u306A\u53CE\u76CA\u67F1\u3065\u304F\u308A\u304C\u5F97\u610F"],
    strengthsKo: ["\uC774\uC9C8\uC801\uC778 \uBD84\uC57C\uB97C \uBE60\uB974\uAC8C \uC5F0\uACB0\uD558\uB294 \uD559\uC2B5\uB825", "\uCF58\uD150\uCE20 \uAE4A\uC774\uC640 \uBE44\uC988\uB2C8\uC2A4 \uAC10\uAC01\uC758 \uD76C\uC18C\uD55C \uC870\uD569", "\uD37C\uC2A4\uB110 \uBE0C\uB79C\uB529\uACFC \uC720\uC5F0\uD55C \uC218\uC775 \uD30C\uC774\uD504\uB77C\uC778 \uAD6C\uCD95"],
    blindSpotZh: "\u60F3\u6CD5\u592A\u591A\u5BB9\u6613\u5206\u6563\u706B\u529B\uFF0C\u4E0A\u534A\u5E74\u805A\u7126\u4E00\u689D\u4E3B\u7DDA\u52DD\u904E\u540C\u6642\u958B\u4E09\u500B\u6230\u5834\u3002",
    blindSpotEn: "Too many parallel ideas dilute compounding; pick one flagship vehicle per quarter.",
    blindSpotJa: "\u767A\u60F3\u304C\u8C4A\u304B\u306A\u5206\u3001\u540C\u6642\u9032\u884C\u3067\u529B\u304C\u5206\u6563\u3057\u304C\u3061\u3067\u3059\u3002\u56DB\u534A\u671F\u3054\u3068\u306B\u4E3B\u8EF8\u3092\u4E00\u3064\u306B\u7D5E\u308B\u3068\u500D\u5897\u3057\u307E\u3059\u3002",
    blindSpotKo: "\uC544\uC774\uB514\uC5B4\uAC00 \uB9CE\uC544 \uD654\uB825\uC774 \uBD84\uC0B0\uB418\uAE30 \uC26C\uC6CC\uC694. \uD55C \uBC88\uC5D0 \uD558\uB098\uC529 \uBA54\uC778 \uD504\uB85C\uC81D\uD2B8\uC5D0 \uC9D1\uC911\uD558\uBA74 \uC131\uACFC\uAC00 \uBC30\uAC00\uB3FC\uC694.",
    ideal: ["IORS", "IOWS"],
    clash: "YORS"
  },
  YRWS: {
    zh: "\u85CF\u92D2\u6295\u8CC7\u5BB6",
    en: "Quiet Compounder",
    ja: "\u9759\u8B10\u30A4\u30F3\u30D9\u30B9\u30BF\u30FC\u578B",
    ko: "\uB0B4\uACF5 \uD22C\uC790\uAC00\uD615",
    taglineZh: "\u5916\u8868\u6EAB\u539A\u3001\u5167\u6838\u6975\u7A69\uFF0C\u6700\u61C2\u5728\u5E02\u5834\u5B89\u975C\u6642\u4F48\u5C40\u5927\u8CC7\u7522\u3002",
    taglineEn: "Calm surface, sharp conviction\u2014accumulates durable value while markets are noisy.",
    taglineJa: "\u7A4F\u3084\u304B\u306A\u7269\u8170\u306E\u5965\u306B\u92ED\u3044\u773C\u529B\u3092\u79D8\u3081\u305F\u8CC7\u7523\u5BB6\u808C\u3002\u5468\u56F2\u304C\u9A12\u3050\u6642\u307B\u3069\u9759\u304B\u306B\u52DD\u6A5F\u3092\u4ED5\u8FBC\u307F\u307E\u3059\u3002",
    taglineKo: "\uAC89\uC73C\uB85C\uB294 \uC628\uD654\uD558\uC9C0\uB9CC \uC18D\uC740 \uB2E8\uB2E8\uD55C \uC2E4\uC18D\uD30C\uC608\uC694. \uC2DC\uC7A5\uC774 \uC870\uC6A9\uD560 \uB54C \uBCF8\uC9C8 \uAC00\uCE58\uB97C \uBA3C\uC800 \uC54C\uC544\uBD10\uC694.",
    strengthsZh: ["\u770B\u4EBA\u770B\u8DA8\u52E2\u6975\u6E96\uFF0C\u4E0D\u6613\u88AB\u60C5\u7DD2\u5E36\u504F", "\u5B88\u8CA1\u8207\u8CC7\u7522\u914D\u7F6E\u80FD\u529B\u51FA\u773E", "\u4F4E\u8ABF\u52D9\u5BE6\uFF0C\u5408\u4F5C\u9ECF\u8457\u5EA6\u9AD8"],
    strengthsEn: ["Unshakeable signal-to-noise filter", "Superior asset retention", "Low-ego, high-trust partner"],
    strengthsJa: ["\u672C\u8CEA\u3068\u96D1\u97F3\u3092\u898B\u5206\u3051\u308B\u30D6\u30EC\u306A\u3044\u5BE9\u7F8E\u773C", "\u8CC7\u7523\u3092\u5B88\u308A\u80B2\u3066\u308B\u5805\u5B9F\u306A\u904B\u7528\u30BB\u30F3\u30B9", "\u63A7\u3048\u3081\u306A\u304C\u3089\u4FE1\u983C\u304C\u539A\u304F\u9577\u304F\u7D44\u3081\u308B\u5354\u696D\u529B"],
    strengthsKo: ["\uC0AC\uB78C\uACFC \uD750\uB984\uC758 \uBCF8\uC9C8\uC744 \uAFF0\uB6AB\uB294 \uD754\uB4E4\uB9BC \uC5C6\uB294 \uB208", "\uC790\uC0B0\uC744 \uC9C0\uD0A4\uACE0 \uBD88\uB9AC\uB294 \uB6F0\uC5B4\uB09C \uAD00\uB9AC \uAC10\uAC01", "\uC694\uB780\uD558\uC9C0 \uC54A\uC9C0\uB9CC \uC624\uB798 \uC2E0\uB8B0\uBC1B\uB294 \uD611\uC5C5 \uC2A4\uD0C0\uC77C"],
    blindSpotZh: "\u4E0D\u611B\u4E3B\u52D5\u5C55\u793A\u6210\u7E3E\uFF0C\u5BB9\u6613\u88AB\u9AD8\u8ABF\u4F46\u5BE6\u529B\u4E0D\u5982\u4F60\u7684\u4EBA\u6436\u8D70\u6AAF\u9762\u8A71\u8A9E\u6B0A\u3002",
    blindSpotEn: "Under-communicating wins lets louder peers capture visibility you earned.",
    blindSpotJa: "\u6210\u679C\u3092\u63A7\u3048\u3081\u306B\u4F1D\u3048\u3059\u304E\u308B\u50BE\u5411\u304C\u3042\u308A\u307E\u3059\u3002\u8981\u6240\u3067\u306F\u5B9F\u7E3E\u3092\u660E\u78BA\u306B\u8A00\u8A9E\u5316\u3057\u3066\u767A\u4FE1\u3057\u307E\u3057\u3087\u3046\u3002",
    blindSpotKo: "\uC131\uACFC\uB97C \uAD73\uC774 \uB4DC\uB7EC\uB0B4\uC9C0 \uC54A\uC544 \uBAA9\uC18C\uB9AC \uD070 \uC0AC\uB78C\uC5D0\uAC8C \uC790\uB9AC\uB97C \uBE8F\uAE30\uAE30 \uC26C\uC6CC\uC694. \uD575\uC2EC \uC131\uACFC\uB294 \uBD84\uBA85\uD788 \uC54C\uB824\uC8FC\uC138\uC694.",
    ideal: ["YOWA", "IOWA"],
    clash: "YORA"
  },
  YRRA: {
    zh: "\u7834\u66C9\u667A\u56CA\u5718",
    en: "Vanguard Mentor",
    ja: "\u6681\u30E1\u30F3\u30BF\u30FC\u578B",
    ko: "\uC0C8\uBCBD \uC9C0\uB7B5\uAC00\uD615",
    taglineZh: "\u81EA\u5E36\u601D\u60F3\u9AD8\u5EA6\u8207\u884C\u52D5\u529B\uFF0C\u5929\u751F\u9069\u5408\u505A\u9867\u554F\u3001\u5275\u8FA6\u4EBA\u6216\u9818\u57DF\u9818\u8896\u3002",
    taglineEn: "Combines conceptual depth with decisive execution\u2014made to advise and lead.",
    taglineJa: "\u9AD8\u3044\u8996\u5EA7\u3068\u6C7A\u65AD\u529B\u3092\u517C\u306D\u5099\u3048\u305F\u53C2\u8B00\u30EA\u30FC\u30C0\u30FC\u3002\u672C\u8CEA\u3092\u5C04\u629C\u304F\u52A9\u8A00\u3067\u5468\u56F2\u3092\u5C0E\u304D\u307E\u3059\u3002",
    taglineKo: "\uAE4A\uC740 \uD1B5\uCC30\uACFC \uCD94\uC9C4\uB825\uC744 \uACB8\uBE44\uD55C \uB9AC\uB354\uD615 \uBA58\uD1A0\uC608\uC694. \uCEE8\uC124\uD134\uD2B8\xB7\uCC3D\uC5C5\uAC00\xB7\uBD84\uC57C \uC804\uBB38\uAC00\uB85C \uBE5B\uC744 \uBC1C\uD574\uC694.",
    strengthsZh: ["\u4E00\u91DD\u898B\u8840\u770B\u7A7F\u5C40\u52E2\u672C\u8CEA", "\u8868\u9054\u5177\u6B0A\u5A01\u611F\u8207\u8AAA\u670D\u529B", "\u8D8A\u5230\u95DC\u9375\u5927\u8003\u8D8A\u80FD\u8D85\u5E38\u767C\u63EE"],
    strengthsEn: ["Cuts straight to root causes", "Persuasive authority", "Peaks in high-stakes reviews"],
    strengthsJa: ["\u554F\u984C\u306E\u672C\u8CEA\u3092\u4E00\u77AC\u3067\u898B\u629C\u304F\u6D1E\u5BDF\u529B", "\u8074\u304D\u624B\u3092\u7D0D\u5F97\u3055\u305B\u308B\u77E5\u7684\u306A\u8AAC\u5F97\u529B", "\u91CD\u8981\u306A\u52DD\u8CA0\u6240\u307B\u3069\u5B9F\u529B\u4EE5\u4E0A\u3092\u767A\u63EE\u3059\u308B\u672C\u756A\u5F37\u3055"],
    strengthsKo: ["\uBB38\uC81C\uC758 \uBCF8\uC9C8\uC744 \uB2E8\uBC88\uC5D0 \uC9DA\uC5B4\uB0B4\uB294 \uD1B5\uCC30\uB825", "\uCCAD\uC911\uC744 \uC124\uB4DD\uD558\uB294 \uD488\uACA9 \uC788\uB294 \uC804\uB2EC\uB825", "\uC911\uC694\uD55C \uC2B9\uBD80\uCC98\uC77C\uC218\uB85D \uAC15\uD574\uC9C0\uB294 \uC2E4\uC804 \uAE30\uC9C8"],
    blindSpotZh: "\u5C0D\u81EA\u5DF1\u8207\u4F34\u4FB6\u6A19\u6E96\u904E\u9AD8\uFF0C\u5BB9\u6613\u5728\u89AA\u5BC6\u95DC\u4FC2\u4E2D\u986F\u5F97\u6311\u5254\u3002",
    blindSpotEn: "High standards can feel like critique to close partners; lead with appreciation.",
    blindSpotJa: "\u81EA\u5206\u306B\u3082\u8EAB\u8FD1\u306A\u76F8\u624B\u306B\u3082\u57FA\u6E96\u304C\u9AD8\u304F\u306A\u308A\u304C\u3061\u3067\u3059\u3002\u6539\u5584\u70B9\u3088\u308A\u5148\u306B\u611F\u8B1D\u3092\u4F1D\u3048\u308B\u3068\u8ABF\u548C\u3057\u307E\u3059\u3002",
    blindSpotKo: "\uC790\uC2E0\uACFC \uAC00\uAE4C\uC6B4 \uC0AC\uB78C\uC5D0\uAC8C \uAE30\uC900\uC774 \uB192\uC544 \uC9C0\uC801\uCC98\uB7FC \uB4E4\uB9B4 \uC218 \uC788\uC5B4\uC694. \uC870\uC5B8\uBCF4\uB2E4 \uC751\uC6D0\uC744 \uBA3C\uC800 \uAC74\uB124\uBCF4\uC138\uC694.",
    ideal: ["IOWS", "IRWS"],
    clash: "IOWA"
  },
  YRRS: {
    zh: "\u539A\u571F\u5B88\u9053\u8005",
    en: "Steadfast Scholar",
    ja: "\u539A\u571F\u30DE\u30A4\u30B9\u30BF\u30FC\u578B",
    ko: "\uB2E8\uB2E8\uD55C \uC7A5\uC778 \uD559\uC790\uD615",
    taglineZh: "\u6DF1\u8015\u5C08\u696D\u3001\u4EE5\u975C\u5236\u52D5\uFF0C\u9760\u53E3\u7891\u8207\u5C08\u696D\u58C1\u58D8\u8D0F\u5F97\u9577\u671F\u7D05\u5229\u3002",
    taglineEn: "Wins through mastery, credibility, and calm long-term craftsmanship.",
    taglineJa: "\u5C02\u9580\u9818\u57DF\u3092\u6DF1\u304F\u6398\u308A\u4E0B\u3052\u3001\u78BA\u304B\u306A\u8155\u3068\u53E3\u7891\u3067\u63FA\u308B\u304C\u306A\u3044\u5730\u4F4D\u3092\u7BC9\u304F\u8077\u4EBA\u578B\u3067\u3059\u3002",
    taglineKo: "\uD55C \uBD84\uC57C\uB97C \uAE4A\uAC8C \uD30C\uACE0\uB4E4\uC5B4 \uB300\uCCB4 \uBD88\uAC00\uB2A5\uD55C \uC2E4\uB825\uACFC \uD3C9\uD310\uC73C\uB85C \uC7A5\uAE30 \uBCF5\uB9AC\uB97C \uC313\uB294 \uD0C0\uC785\uC774\uC5D0\uC694.",
    strengthsZh: ["\u8010\u5F97\u4F4F\u5BC2\u5BDE\uFF0C\u80FD\u6253\u78E8\u51FA\u7A00\u7F3A\u786C\u5BE6\u529B", "\u60C5\u7DD2\u7A69\u5B9A\uFF0C\u662F\u5718\u968A\u8207\u5BB6\u5EAD\u7684\u5B9A\u6D77\u795E\u91DD", "\u4E2D\u665A\u5E74\u8072\u671B\u8207\u88AB\u52D5\u6536\u76CA\u540C\u6B65\u62AC\u5347"],
    strengthsEn: ["Deep domain moat", "Emotional anchor for teams & family", "Strong late-stage prestige"],
    strengthsJa: ["\u5730\u9053\u306A\u7814\u947D\u3092\u7D9A\u3051\u5E0C\u5C11\u306A\u5C02\u9580\u6027\u3092\u7BC9\u304F\u529B", "\u5468\u56F2\u306B\u5B89\u5FC3\u611F\u3092\u4E0E\u3048\u308B\u5B89\u5B9A\u3057\u305F\u7CBE\u795E\u6027", "\u30AD\u30E3\u30EA\u30A2\u5F8C\u534A\u307B\u3069\u540D\u58F0\u3068\u53CE\u76CA\u304C\u4F38\u3073\u308B\u5927\u5668\u578B"],
    strengthsKo: ["\uBB35\uBB35\uD788 \uC2E4\uB825\uC744 \uAC08\uACE0\uB2E6\uC544 \uB3C5\uBCF4\uC801 \uC804\uBB38\uC131\uC744 \uB9CC\uB4DC\uB294 \uD798", "\uD300\uACFC \uAC00\uC871\uC758 \uC911\uC2EC\uC744 \uC7A1\uC544\uC8FC\uB294 \uC548\uC815\uB41C \uC815\uC11C", "\uC2DC\uAC04\uC774 \uC313\uC77C\uC218\uB85D \uBA85\uC131\uACFC \uC218\uC775\uC774 \uD568\uAED8 \uC62C\uB77C\uAC00\uB294 \uB300\uAE30\uB9CC\uC131\uD615"],
    blindSpotZh: "\u5C0D\u4EBA\u60C5\u4E16\u6545\u8207\u5546\u696D\u8B8A\u73FE\u7BC0\u594F\u504F\u6162\uFF0C\u9700\u8981\u4E3B\u52D5\u914D\u4E00\u4F4D\u61C2\u884C\u92B7\u7684\u642D\u6A94\u3002",
    blindSpotEn: "Commercial packaging lags behind skill\u2014pair with a sharp distribution partner.",
    blindSpotJa: "\u5B9F\u529B\u306B\u5BFE\u3057\u3066\u81EA\u5DF1PR\u3084\u8CA9\u58F2\u8A2D\u8A08\u304C\u5F8C\u56DE\u3057\u306B\u306A\u308A\u304C\u3061\u3067\u3059\u3002\u767A\u4FE1\u304C\u5F97\u610F\u306A\u76F8\u68D2\u3068\u7D44\u3080\u3068\u98DB\u8E8D\u3057\u307E\u3059\u3002",
    blindSpotKo: "\uC2E4\uB825\uC5D0 \uBE44\uD574 \uB9C8\uCF00\uD305\uACFC \uC218\uC775\uD654 \uC18D\uB3C4\uAC00 \uB290\uB9B4 \uC218 \uC788\uC5B4\uC694. \uD310\uB85C\uB97C \uC798 \uC5EC\uB294 \uD30C\uD2B8\uB108\uC640 \uD611\uC5C5\uD558\uBA74 \uC88B\uC544\uC694.",
    ideal: ["YOWA", "YRWA"],
    clash: "YOWA"
  },
  IOWA: {
    zh: "\u9748\u5149\u9020\u5922\u5E2B",
    en: "Velvet Visionary",
    ja: "\u970A\u5149\u30D3\u30B8\u30E7\u30CA\u30EA\u30FC\u578B",
    ko: "\uC601\uAC10 \uD06C\uB9AC\uC5D0\uC774\uD130\uD615",
    taglineZh: "\u7D30\u81A9\u76F4\u89BA\u8207\u7206\u767C\u5275\u610F\u4E26\u5B58\uFF0C\u7E3D\u80FD\u7CBE\u6E96\u8E29\u4E2D\u5BE9\u7F8E\u8207\u60C5\u7DD2\u98A8\u53E3\u3002",
    taglineEn: "Pairs subtle intuition with bold creative execution\u2014reads cultural waves early.",
    taglineJa: "\u7E4A\u7D30\u306A\u611F\u6027\u3068\u5927\u80C6\u306A\u8868\u73FE\u529B\u3092\u4F75\u305B\u6301\u3064\u30AF\u30EA\u30A8\u30A4\u30BF\u30FC\u3002\u6642\u4EE3\u306E\u7A7A\u6C17\u3068\u7F8E\u610F\u8B58\u3092\u3044\u3061\u65E9\u304F\u63B4\u307F\u307E\u3059\u3002",
    taglineKo: "\uC12C\uC138\uD55C \uC9C1\uAD00\uACFC \uD3ED\uBC1C\uC801\uC778 \uCC3D\uC758\uB825\uC744 \uD568\uAED8 \uC9C0\uB2CC \uD0C0\uC785\uC774\uC5D0\uC694. \uD2B8\uB80C\uB4DC\uC640 \uAC10\uC131 \uD3EC\uC778\uD2B8\uB97C \uAC00\uC7A5 \uBA3C\uC800 \uC77D\uC5B4\uB0B4\uC694.",
    strengthsZh: ["\u5BE9\u7F8E\u3001\u5171\u60C5\u8207\u5167\u5BB9\u611F\u67D3\u529B\u6975\u5F37", "\u64C5\u9577\u5F9E\u5C0F\u773E\u75DB\u9EDE\u5207\u51FA\u7206\u6B3E\u6A5F\u6703", "\u67D4\u6027\u8AAA\u670D\u529B\u5F80\u5F80\u6BD4\u786C\u78B0\u786C\u66F4\u6709\u6548"],
    strengthsEn: ["High aesthetic & emotional intelligence", "Spots breakout niches early", "Effortless soft persuasion"],
    strengthsJa: ["\u4EBA\u306E\u5FC3\u3092\u52D5\u304B\u3059\u9AD8\u3044\u5BE9\u7F8E\u773C\u3068\u5171\u611F\u529B", "\u30CB\u30C3\u30C1\u306A\u9055\u548C\u611F\u304B\u3089\u30D2\u30C3\u30C8\u3092\u751F\u3080\u4F01\u753B\u529B", "\u67D4\u3089\u304B\u306A\u5BFE\u8A71\u3067\u76F8\u624B\u306E\u5FC3\u3092\u89E3\u304F\u8AAC\u5F97\u30BB\u30F3\u30B9"],
    strengthsKo: ["\uC0AC\uB78C\uC758 \uB9C8\uC74C\uC744 \uC6C0\uC9C1\uC774\uB294 \uB6F0\uC5B4\uB09C \uBBF8\uAC10\uACFC \uACF5\uAC10\uB825", "\uC791\uC740 \uD2C8\uC0C8\uC5D0\uC11C \uD788\uD2B8\uC791\uC744 \uBF51\uC544\uB0B4\uB294 \uAE30\uD68D \uAC10\uAC01", "\uBD80\uB4DC\uB7FD\uC9C0\uB9CC \uAC15\uD558\uAC8C \uC2A4\uBA70\uB4DC\uB294 \uC124\uB4DD\uB825"],
    blindSpotZh: "\u60C5\u7DD2\u8D77\u4F0F\u6703\u76F4\u63A5\u5F71\u97FF\u57F7\u884C\u6548\u7387\uFF0C\u5EFA\u7ACB\u56FA\u5B9A\u4F5C\u606F\u8207\u754C\u7DDA\u662F\u6700\u5927\u69D3\u687F\u3002",
    blindSpotEn: "Mood swings directly impact output\u2014protect energy boundaries and rhythm.",
    blindSpotJa: "\u6C17\u5206\u306E\u6CE2\u304C\u305D\u306E\u307E\u307E\u751F\u7523\u6027\u306B\u76F4\u7D50\u3057\u3084\u3059\u3044\u30BF\u30A4\u30D7\u3002\u751F\u6D3B\u30EA\u30BA\u30E0\u3068\u5FC3\u306E\u5883\u754C\u7DDA\u3092\u5B88\u308B\u3053\u3068\u304C\u6700\u5927\u306E\u9375\u3067\u3059\u3002",
    blindSpotKo: "\uAC10\uC815 \uAE30\uBCF5\uC774 \uC2E4\uD589\uB825\uC5D0 \uBC14\uB85C \uC601\uD5A5\uC744 \uC904 \uC218 \uC788\uC5B4\uC694. \uADDC\uCE59\uC801\uC778 \uB8E8\uD2F4\uACFC \uC5D0\uB108\uC9C0 \uACBD\uACC4\uC120 \uAD00\uB9AC\uAC00 \uD575\uC2EC\uC774\uC5D0\uC694.",
    ideal: ["YOWS", "YORS"],
    clash: "YORA"
  },
  IOWS: {
    zh: "\u7389\u7422\u7CBE\u7B97\u5E2B",
    en: "Precision Curator",
    ja: "\u7CBE\u7DFB\u30AD\u30E5\u30EC\u30FC\u30BF\u30FC\u578B",
    ko: "\uC815\uBC00 \uD050\uB808\uC774\uD130\uD615",
    taglineZh: "\u4EE5\u67D4\u514B\u525B\u3001\u6975\u81F4\u63A7\u5834\uFF0C\u64C5\u9577\u628A\u8907\u96DC\u7D30\u7BC0\u6253\u78E8\u6210\u9AD8\u6EA2\u50F9\u7CBE\u54C1\u3002",
    taglineEn: "Refines complex details into high-margin craftsmanship with calm precision.",
    taglineJa: "\u67D4\u3089\u304B\u306A\u6240\u4F5C\u306E\u5965\u306B\u7DFB\u5BC6\u306A\u8A2D\u8A08\u529B\u3092\u5099\u3048\u3001\u7D30\u90E8\u3092\u78E8\u304D\u4E0A\u3052\u3066\u9AD8\u4ED8\u52A0\u4FA1\u5024\u3092\u751F\u307F\u51FA\u3057\u307E\u3059\u3002",
    taglineKo: "\uBD80\uB4DC\uB7EC\uC6B4 \uD0DC\uB3C4 \uB4A4\uC5D0 \uC815\uAD50\uD55C \uC644\uC131\uB3C4\uB97C \uAC16\uCD98 \uD0C0\uC785\uC774\uC5D0\uC694. \uB514\uD14C\uC77C\uC744 \uB2E4\uB4EC\uC5B4 \uD504\uB9AC\uBBF8\uC5C4 \uAC00\uCE58\uB97C \uB9CC\uB4E4\uC5B4\uC694.",
    strengthsZh: ["\u6975\u4F73\u7684\u54C1\u8CEA\u63A7\u7BA1\u8207\u8CA1\u52D9\u654F\u92B3\u5EA6", "\u8AC7\u5224\u8A9E\u6C23\u67D4\u548C\u4F46\u5E95\u7DDA\u6975\u786C", "\u64C5\u9577\u7D93\u71DF\u9AD8\u6DE8\u503C\u5BA2\u6236\u8207\u9577\u671F\u53E3\u7891"],
    strengthsEn: ["High-margin product taste", "Soft voice, firm boundaries", "Strong retention with premium clients"],
    strengthsJa: ["\u59A5\u5354\u306E\u306A\u3044\u54C1\u8CEA\u7BA1\u7406\u3068\u512A\u308C\u305F\u63A1\u7B97\u611F\u899A", "\u7A4F\u3084\u304B\u306A\u53E3\u8ABF\u306A\u304C\u3089\u82AF\u3092\u66F2\u3052\u306A\u3044\u4EA4\u6E09\u529B", "\u512A\u826F\u9867\u5BA2\u304B\u3089\u9577\u304F\u9078\u3070\u308C\u7D9A\u3051\u308B\u4E01\u5BE7\u306A\u95A2\u4FC2\u69CB\u7BC9"],
    strengthsKo: ["\uB192\uC740 \uC644\uC131\uB3C4 \uAE30\uC900\uACFC \uC608\uB9AC\uD55C \uC218\uC775 \uAC10\uAC01", "\uB9D0\uD22C\uB294 \uBD80\uB4DC\uB7FD\uC9C0\uB9CC \uAE30\uC900\uC740 \uB2E8\uD638\uD55C \uD611\uC0C1\uB825", "\uD504\uB9AC\uBBF8\uC5C4 \uACE0\uAC1D\uACFC \uC624\uB798\uAC00\uB294 \uC2E0\uB8B0 \uAD00\uACC4 \uAD6C\uCD95"],
    blindSpotZh: "\u8FFD\u6C42\u5B8C\u7F8E\u5BB9\u6613\u62D6\u5EF6\u4E0A\u7DDA\u6642\u6A5F\uFF0C\u8A18\u4F4F\u300C\u5148\u767C\u4F48\u518D\u8FED\u4EE3\u300D\u66F4\u5229\u8CA1\u904B\u3002",
    blindSpotEn: "Perfectionism can delay launches; shipping at 85% compounds faster.",
    blindSpotJa: "\u5B8C\u74A7\u3092\u6C42\u3081\u3059\u304E\u3066\u516C\u958B\u306E\u30BF\u30A4\u30DF\u30F3\u30B0\u3092\u9003\u3057\u304C\u3061\u3067\u3059\u300285\u70B9\u3067\u4E16\u306B\u51FA\u3057\u3066\u78E8\u304F\u59FF\u52E2\u304C\u91D1\u904B\u3092\u4F38\u3070\u3057\u307E\u3059\u3002",
    blindSpotKo: "\uC644\uBCBD\uC8FC\uC758 \uB54C\uBB38\uC5D0 \uCD9C\uC2DC \uC2DC\uAE30\uB97C \uBBF8\uB8E8\uAE30 \uC26C\uC6CC\uC694. 85% \uC644\uC131\uB3C4\uC5D0\uC11C \uBA3C\uC800 \uC120\uBCF4\uC774\uACE0 \uB2E4\uB4EC\uB294 \uD3B8\uC774 \uD6E8\uC52C \uC720\uB9AC\uD574\uC694.",
    ideal: ["YORA", "YRRA"],
    clash: "YOWA"
  },
  IORA: {
    zh: "\u6697\u591C\u7B56\u58EB\u578B",
    en: "Shadow Tactician",
    ja: "\u9759\u591C\u306E\u7B56\u58EB\u578B",
    ko: "\uADF8\uB9BC\uC790 \uCC45\uB7B5\uAC00\uD615",
    taglineZh: "\u6D1E\u5BDF\u4EBA\u6027\u8207\u6B0A\u529B\u7D50\u69CB\uFF0C\u4E0D\u52D5\u8072\u8272\u5C31\u628A\u5C40\u52E2\u63A8\u5411\u5C0D\u81EA\u5DF1\u6709\u5229\u7684\u65B9\u5411\u3002",
    taglineEn: "Reads unspoken incentives effortlessly and positions moves three steps ahead.",
    taglineJa: "\u4EBA\u306E\u672C\u97F3\u3068\u529B\u95A2\u4FC2\u3092\u9759\u304B\u306B\u898B\u629C\u304D\u3001\u4E09\u624B\u5148\u3092\u8AAD\u3093\u3067\u6D41\u308C\u3092\u5473\u65B9\u306B\u3064\u3051\u308B\u6226\u7565\u5BB6\u3067\u3059\u3002",
    taglineKo: "\uC0AC\uB78C\uC758 \uC18D\uB0B4\uC640 \uD310\uC758 \uC5ED\uD559\uC744 \uC870\uC6A9\uD788 \uAFF0\uB6AB\uACE0 \uC138 \uC218 \uC55E\uC744 \uB0B4\uB2E4\uBCF4\uBA70 \uD750\uB984\uC744 \uC720\uB9AC\uD558\uAC8C \uC774\uB044\uB294 \uC804\uB7B5\uAC00\uC608\uC694.",
    strengthsZh: ["\u6975\u5F37\u7684\u5371\u6A5F\u9810\u5224\u8207\u535A\u5F08\u80FD\u529B", "\u8A71\u5C11\u4F46\u53E5\u53E5\u5207\u4E2D\u8981\u5BB3", "\u9069\u5408\u5E55\u5F8C\u64CD\u76E4\u3001\u8CC7\u672C\u8207\u9AD8\u96E3\u5EA6\u8AC7\u5224"],
    strengthsEn: ["Anticipates risk before others see it", "High strategic leverage", "Thrives in complex negotiations"],
    strengthsJa: ["\u5371\u6A5F\u306E\u82BD\u3092\u8AB0\u3088\u308A\u65E9\u304F\u5BDF\u77E5\u3059\u308B\u5148\u8AAD\u307F\u529B", "\u5C11\u306A\u3044\u8A00\u8449\u3067\u6838\u5FC3\u3092\u5C04\u629C\u304F\u7684\u78BA\u306A\u5224\u65AD", "\u9AD8\u5EA6\u306A\u4EA4\u6E09\u3084\u6C34\u9762\u4E0B\u306E\u6226\u7565\u8A2D\u8A08\u306B\u629C\u7FA4\u306E\u5F37\u307F"],
    strengthsKo: ["\uB0A8\uB4E4\uBCF4\uB2E4 \uBA3C\uC800 \uB9AC\uC2A4\uD06C\uB97C \uAC10\uC9C0\uD558\uB294 \uC608\uCE21\uB825", "\uB9D0\uC218\uB294 \uC801\uC9C0\uB9CC \uD575\uC2EC\uC744 \uC815\uD655\uD788 \uCC0C\uB974\uB294 \uD1B5\uCC30", "\uACE0\uB09C\uB3C4 \uD611\uC0C1\uACFC \uBB3C\uBC11 \uC804\uB7B5 \uC124\uACC4\uC5D0 \uD0C1\uC6D4\uD55C \uAC10\uAC01"],
    blindSpotZh: "\u9632\u5099\u5FC3\u504F\u91CD\uFF0C\u611F\u60C5\u88E1\u5BB9\u6613\u8A66\u63A2\u5C0D\u65B9\u800C\u4E0D\u9858\u5148\u4EA4\u5E95\u3002",
    blindSpotEn: "Guardedness slows intimacy; let trusted allies see your real cards.",
    blindSpotJa: "\u8B66\u6212\u5FC3\u304C\u5F37\u304F\u3001\u89AA\u5BC6\u306A\u95A2\u4FC2\u3067\u3082\u672C\u97F3\u3092\u96A0\u3057\u304C\u3061\u3067\u3059\u3002\u4FE1\u983C\u3067\u304D\u308B\u76F8\u624B\u306B\u306F\u4E00\u6B69\u5FC3\u3092\u958B\u3044\u3066\u307F\u3066\u3002",
    blindSpotKo: "\uBC29\uC5B4\uC2EC\uC774 \uAC15\uD574 \uAC00\uAE4C\uC6B4 \uC0AC\uC774\uC5D0\uC11C\uB3C4 \uBA3C\uC800 \uB9C8\uC74C\uC744 \uC5F4\uAE30 \uC5B4\uB824\uC6CC\uD560 \uC218 \uC788\uC5B4\uC694. \uBBFF\uB294 \uC0AC\uB78C\uC5D0\uAC90 \uC194\uC9C1\uD568\uC744 \uBCF4\uC5EC\uC8FC\uC138\uC694.",
    ideal: ["YRWS", "YOWS"],
    clash: "YOWA"
  },
  IORS: {
    zh: "\u6E05\u6CC9\u79E9\u5E8F\u5E2B",
    en: "Harmonic Steward",
    ja: "\u6E05\u6CC9\u30B9\u30C1\u30E5\u30EF\u30FC\u30C9\u578B",
    ko: "\uB9D1\uC740 \uC9C8\uC11C \uC218\uD638\uC790\uD615",
    taglineZh: "\u5167\u6582\u81EA\u5F8B\u3001\u4EE5\u79AE\u5FA1\u5C40\uFF0C\u5728\u9AD8\u5EA6\u5C08\u696D\u8207\u4FE1\u4EFB\u5BC6\u96C6\u578B\u9818\u57DF\u6975\u5177\u512A\u52E2\u3002",
    taglineEn: "Quietly disciplined and deeply trustworthy\u2014excels in high-trust professions.",
    taglineJa: "\u8AA0\u5B9F\u306A\u898F\u5F8B\u3068\u7A4F\u3084\u304B\u306A\u6C17\u914D\u308A\u3067\u5834\u3092\u6574\u3048\u308B\u5B9F\u52D9\u5BB6\u3002\u9AD8\u3044\u4FE1\u983C\u304C\u6C42\u3081\u3089\u308C\u308B\u9818\u57DF\u3067\u8F1D\u304D\u307E\u3059\u3002",
    taglineKo: "\uCC28\uBD84\uD55C \uC790\uAE30\uAD00\uB9AC\uC640 \uB2E8\uC815\uD55C \uB9E4\uB108\uB85C \uC2E0\uB8B0\uB97C \uC313\uB294 \uD0C0\uC785\uC774\uC5D0\uC694. \uC804\uBB38\uC131\uACFC \uC2E0\uC6A9\uC774 \uC911\uC694\uD55C \uBD84\uC57C\uC5D0\uC11C \uAC15\uD574\uC694.",
    strengthsZh: ["\u7D30\u7BC0\u63A7\u8207\u5408\u898F\u610F\u8B58\u6EFF\u5206", "\u4EBA\u969B\u76F8\u8655\u8212\u670D\u4E0D\u5177\u653B\u64CA\u6027", "\u8D8A\u7A69\u5B9A\u7684\u5E73\u53F0\u8D8A\u80FD\u653E\u5927\u4F60\u7684\u8907\u5229"],
    strengthsEn: ["Impeccable reliability", "Low-friction collaborator", "Compounds steadily in quality platforms"],
    strengthsJa: ["\u629C\u304B\u308A\u306A\u3044\u5B9F\u52D9\u7CBE\u5EA6\u3068\u9AD8\u3044\u8AA0\u5B9F\u3055", "\u5468\u56F2\u306B\u4F59\u8A08\u306A\u6469\u64E6\u3092\u751F\u307E\u306A\u3044\u5FC3\u5730\u3088\u3044\u5354\u8ABF\u6027", "\u8CEA\u306E\u9AD8\u3044\u57FA\u76E4\u307B\u3069\u7740\u5B9F\u306B\u8A55\u4FA1\u304C\u7A4D\u307F\u4E0A\u304C\u308B\u8907\u5229\u578B"],
    strengthsKo: ["\uBE48\uD2C8\uC5C6\uB294 \uB514\uD14C\uC77C\uACFC \uB192\uC740 \uC2E0\uB8B0\uB3C4", "\uD568\uAED8 \uC77C\uD558\uAE30 \uD3B8\uC548\uD55C \uBD80\uB4DC\uB7EC\uC6B4 \uD611\uC5C5 \uB9E4\uB108", "\uD0C4\uD0C4\uD55C \uD50C\uB7AB\uD3FC\uC77C\uC218\uB85D \uC131\uACFC\uAC00 \uBCF5\uB9AC\uB85C \uCEE4\uC9C0\uB294 \uD0C0\uC785"],
    blindSpotZh: "\u5BB9\u6613\u59D4\u5C48\u81EA\u5DF1\u6210\u5168\u5927\u5C40\uFF0C2027 \u5FC5\u9808\u5B78\u6703\u76F4\u63A5\u958B\u50F9\u8207\u8AAA\u300C\u4E0D\u300D\u3002",
    blindSpotEn: "Over-accommodating others drains leverage\u2014name your price clearly in 2027.",
    blindSpotJa: "\u5468\u56F2\u3092\u512A\u5148\u3057\u3066\u81EA\u5206\u306E\u6761\u4EF6\u3092\u8B72\u308A\u3059\u304E\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u30022027\u5E74\u306F\u5BFE\u4FA1\u3068\u5883\u754C\u7DDA\u3092\u5802\u3005\u3068\u793A\u3057\u307E\u3057\u3087\u3046\u3002",
    blindSpotKo: "\uC8FC\uBCC0\uC744 \uBC30\uB824\uD558\uB2E4 \uB0B4 \uBAAB\uC744 \uC591\uBCF4\uD558\uAE30 \uC26C\uC6CC\uC694. 2027\uB144\uC5D0\uB294 \uC6D0\uD558\uB294 \uC870\uAC74\uC744 \uBD84\uBA85\uD788 \uB9D0\uD558\uACE0 \uAC70\uC808\uD560 \uC904 \uC54C\uC544\uC57C \uD574\uC694.",
    ideal: ["YRWA", "YOWA"],
    clash: "YOWS"
  },
  IRWA: {
    zh: "\u661F\u6CB3\u6355\u624B\u578B",
    en: "Intuitive Alchemist",
    ja: "\u661F\u6CB3\u30A2\u30EB\u30B1\u30DF\u30B9\u30C8\u578B",
    ko: "\uC740\uD558\uC218 \uC5F0\uAE08\uC220\uC0AC\uD615",
    taglineZh: "\u5167\u5728\u611F\u77E5\u529B\u6975\u6DF1\u3001\u53C8\u6562\u7528\u65B0\u65B9\u5F0F\u8B8A\u73FE\uFF0C\u5929\u751F\u9069\u5408\u5167\u5BB9\u3001\u7642\u7652\u8207\u79D1\u6280\u8DE8\u754C\u3002",
    taglineEn: "Translates deep inner pattern recognition into modern products, media, and wealth.",
    taglineJa: "\u6DF1\u3044\u76F4\u611F\u3068\u73FE\u4EE3\u7684\u306A\u4ED5\u7D44\u307F\u5316\u3092\u7D50\u3073\u3064\u3051\u308B\u932C\u91D1\u8853\u5E2B\u3002\u611F\u6027\u306E\u4FA1\u5024\u3092\u5F62\u3042\u308B\u6210\u679C\u3078\u5909\u3048\u307E\u3059\u3002",
    taglineKo: "\uAE4A\uC740 \uB0B4\uBA74 \uAC10\uAC01\uC744 \uD604\uB300\uC801\uC778 \uCF58\uD150\uCE20\xB7\uD504\uB85C\uB355\uD2B8 \uC218\uC775\uC73C\uB85C \uD480\uC5B4\uB0B4\uB294 \uD0C0\uC785\uC774\uC5D0\uC694. \uAC10\uC131\uACFC \uAE30\uC220\uC758 \uAC00\uAD50 \uC5ED\uD560\uC744 \uD574\uC694.",
    strengthsZh: ["\u5C0D\u4EBA\u5FC3\u9700\u6C42\u6709\u8D85\u5F37\u96F7\u9054", "\u9748\u611F\u4F86\u6642\u7522\u51FA\u5BC6\u5EA6\u6975\u9AD8", "\u80FD\u628A\u51B7\u51B0\u51B0\u7684\u5DE5\u5177\u505A\u51FA\u6EAB\u5EA6\u611F"],
    strengthsEn: ["Uncanny radar for human needs", "High creative burst velocity", "Turns utility into resonance"],
    strengthsJa: ["\u4EBA\u306E\u6F5C\u5728\u30CB\u30FC\u30BA\u3092\u92ED\u304F\u6349\u3048\u308B\u611F\u53D7\u6027", "\u9583\u304D\u304C\u964D\u308A\u305F\u3068\u304D\u306E\u5727\u5012\u7684\u306A\u30A2\u30A6\u30C8\u30D7\u30C3\u30C8\u529B", "\u6A5F\u80FD\u3084\u4ED5\u7D44\u307F\u306B\u6E29\u304B\u306A\u7269\u8A9E\u3092\u5BBF\u3089\u305B\u308B\u8868\u73FE\u529B"],
    strengthsKo: ["\uC0AC\uB78C\uB4E4\uC758 \uC228\uC740 \uB2C8\uC988\uB97C \uC77D\uC5B4\uB0B4\uB294 \uC608\uB9AC\uD55C \uB808\uC774\uB354", "\uC601\uAC10\uC774 \uC62C \uB54C \uD3ED\uBC1C\uC801\uC73C\uB85C \uC3DF\uC544\uB0B4\uB294 \uCC3D\uC791 \uC5D0\uB108\uC9C0", "\uCC28\uAC00\uC6B4 \uB3C4\uAD6C\uC5D0\uB3C4 \uB530\uB73B\uD55C \uC628\uAE30\uB97C \uB2F4\uB294 \uAC10\uAC01"],
    blindSpotZh: "\u5BB9\u6613\u904E\u5EA6\u5438\u6536\u5916\u754C\u7126\u616E\uFF0C\u5B9A\u671F\u7559\u767D\u6BD4\u76F2\u76EE\u793E\u4EA4\u66F4\u80FD\u5E36\u4F86\u8CB4\u4EBA\u3002",
    blindSpotEn: "Absorbs external noise easily; scheduled solitude attracts better opportunities.",
    blindSpotJa: "\u5468\u56F2\u306E\u4E0D\u5B89\u3084\u96D1\u97F3\u3092\u5438\u53CE\u3057\u3084\u3059\u3044\u7E4A\u7D30\u3055\u304C\u3042\u308A\u307E\u3059\u3002\u610F\u8B58\u7684\u306A\u9759\u990A\u306E\u6642\u9593\u304C\u826F\u7E01\u3092\u5F15\u304D\u5BC4\u305B\u307E\u3059\u3002",
    blindSpotKo: "\uC8FC\uBCC0\uC758 \uBD88\uC548\uACFC \uC18C\uC74C\uC744 \uC27D\uAC8C \uD761\uC218\uD574\uC694. \uC5B5\uC9C0 \uC778\uB9E5 \uBAA8\uC784\uBCF4\uB2E4 \uD63C\uC790\uB9CC\uC758 \uC5EC\uBC31 \uC2DC\uAC04\uC774 \uC624\uD788\uB824 \uADC0\uC778\uC744 \uBD88\uB7EC\uC918\uC694.",
    ideal: ["YOWS", "YORS"],
    clash: "YORA"
  },
  IRWS: {
    zh: "\u975C\u6C34\u805A\u8CA1\u5E2B",
    en: "Deep-Water Custodian",
    ja: "\u9759\u6C34\u30AB\u30B9\u30C8\u30C7\u30A3\u30A2\u30F3\u578B",
    ko: "\uACE0\uC694\uD55C \uC7AC\uBB3C \uC218\uD638\uC790\uD615",
    taglineZh: "\u6162\u71B1\u4F46\u5F8C\u52C1\u9A5A\u4EBA\uFF0C\u9760\u6DF1\u5EA6\u7406\u89E3\u8207\u7A69\u5065\u8907\u5229\u9ED8\u9ED8\u62C9\u958B\u8EAB\u50F9\u5DEE\u8DDD\u3002",
    taglineEn: "Quietly unstoppable\u2014builds enduring wealth through patience and deep judgment.",
    taglineJa: "\u7ACB\u3061\u4E0A\u304C\u308A\u306F\u7A4F\u3084\u304B\u3067\u3082\u5E95\u529B\u304C\u6BB5\u9055\u3044\u306E\u9577\u671F\u578B\u3002\u6DF1\u3044\u898B\u6975\u3081\u3068\u5FCD\u8010\u3067\u78BA\u304B\u306A\u8CC7\u7523\u3092\u7BC9\u304D\u307E\u3059\u3002",
    taglineKo: "\uCC9C\uCC9C\uD788 \uB2EC\uAD88\uC9C0\uC9C0\uB9CC \uB4B7\uC2EC\uC774 \uBB34\uC11C\uC6B4 \uD0C0\uC785\uC774\uC5D0\uC694. \uAE4A\uC740 \uC548\uBAA9\uACFC \uAFB8\uC900\uD568\uC73C\uB85C \uC870\uC6A9\uD788 \uACA9\uCC28\uB97C \uBC8C\uB824\uC694.",
    strengthsZh: ["\u6975\u8010\u58D3\u529B\uFF0C\u4E0D\u53D7\u77ED\u671F\u566A\u97F3\u52D5\u6416", "\u7406\u8CA1\u8207\u9078\u5408\u4F5C\u5C0D\u8C61\u773C\u5149\u6975\u6BD2", "\u611F\u60C5\u5C08\u4E00\u4E14\u6CE8\u91CD\u9577\u9060\u5B89\u5168\u611F"],
    strengthsEn: ["Immune to short-term hype", "Discerning about partners & capital", "Deeply loyal long-term builder"],
    strengthsJa: ["\u76EE\u5148\u306E\u6D41\u884C\u306B\u632F\u308A\u56DE\u3055\u308C\u306A\u3044\u4E0D\u52D5\u306E\u843D\u3061\u7740\u304D", "\u30D1\u30FC\u30C8\u30CA\u30FC\u3084\u6295\u8CC7\u5148\u3092\u898B\u6975\u3081\u308B\u92ED\u3044\u9078\u7403\u773C", "\u4E00\u5EA6\u7D50\u3093\u3060\u7E01\u3092\u5927\u5207\u306B\u3059\u308B\u8AA0\u5B9F\u306A\u4E00\u9014\u3055"],
    strengthsKo: ["\uB2E8\uAE30 \uC720\uD589\uC5D0 \uD754\uB4E4\uB9AC\uC9C0 \uC54A\uB294 \uB2E8\uB2E8\uD55C \uC911\uC2EC", "\uD30C\uD2B8\uB108\uC640 \uD22C\uC790\uCC98\uB97C \uACE0\uB974\uB294 \uC815\uD655\uD55C \uC548\uBAA9", "\uD55C\uBC88 \uB9FA\uC740 \uC778\uC5F0\uC744 \uB05D\uAE4C\uC9C0 \uC9C0\uD0A4\uB294 \uAE4A\uC740 \uC2E0\uB8B0"],
    blindSpotZh: "\u6C7A\u7B56\u671F\u504F\u9577\uFF0C\u9047\u5230\u660E\u78BA\u6B63\u7DE3\u6216\u597D\u6A5F\u6703\u6642\u8981\u679C\u65B7\u7D66\u51FA\u56DE\u61C9\u3002",
    blindSpotEn: "Deliberation can read as hesitation\u2014signal commitment clearly when it's right.",
    blindSpotJa: "\u719F\u8003\u306E\u6642\u9593\u304C\u9577\u304F\u3001\u76F8\u624B\u306B\u8FF7\u3044\u3068\u8AA4\u89E3\u3055\u308C\u304C\u3061\u3067\u3059\u3002\u78BA\u4FE1\u3092\u6301\u3066\u305F\u6642\u306F\u65E9\u3081\u306E\u610F\u601D\u8868\u793A\u3092\u3002",
    blindSpotKo: "\uC2E0\uC911\uD788 \uACE0\uBBFC\uD558\uB294 \uC2DC\uAC04\uC774 \uAE38\uC5B4 \uC0C1\uB300\uC5D0\uAC90 \uB9DD\uC124\uC784\uC73C\uB85C \uBCF4\uC77C \uC218 \uC788\uC5B4\uC694. \uD655\uC2E0\uC774 \uB4E4\uBA74 \uBD84\uBA85\uD558\uAC8C \uD654\uB2F5\uD574 \uC8FC\uC138\uC694.",
    ideal: ["YOWA", "YORA"],
    clash: "YOWA"
  },
  IRRA: {
    zh: "\u5FAE\u5149\u6D1E\u5BDF\u8005",
    en: "Quiet Luminary",
    ja: "\u5FAE\u5149\u30EB\u30DF\u30CA\u30EA\u30FC\u578B",
    ko: "\uC740\uBE5B \uD1B5\uCC30\uC790\uD615",
    taglineZh: "\u5B89\u975C\u537B\u6975\u5177\u7A7F\u900F\u529B\uFF0C\u5E38\u5728\u95DC\u9375\u8F49\u6298\u9EDE\u4E00\u53E5\u8A71\u9EDE\u9192\u6574\u500B\u5718\u968A\u3002",
    taglineEn: "Soft-spoken yet penetrating; sees the structural turning point before anyone else.",
    taglineJa: "\u9759\u304B\u306A\u4F47\u307E\u3044\u306E\u4E2D\u306B\u92ED\u3044\u77E5\u6027\u3092\u5BBF\u3059\u6D1E\u5BDF\u8005\u3002\u7BC0\u76EE\u306E\u4E00\u8A00\u3067\u5168\u4F53\u306E\u8996\u754C\u3092\u30AF\u30EA\u30A2\u306B\u3057\u307E\u3059\u3002",
    taglineKo: "\uC870\uC6A9\uD558\uC9C0\uB9CC \uAFF0\uB6AB\uB294 \uD798\uC774 \uAC15\uD55C \uD1B5\uCC30\uC790\uC608\uC694. \uACB0\uC815\uC801 \uC21C\uAC04\uC758 \uD55C\uB9C8\uB514\uB85C \uC804\uCCB4\uC758 \uBC29\uD5A5\uC744 \uBC1D\uD600\uC918\uC694.",
    strengthsZh: ["\u62BD\u8C61\u601D\u8003\u8207\u7CFB\u7D71\u5206\u6790\u6975\u5F37", "\u81EA\u5E36\u6587\u96C5\u6B0A\u5A01\uFF0C\u4E0D\u6012\u81EA\u5A01", "\u9069\u5408\u7814\u7A76\u3001\u7B56\u7565\u3001\u8A2D\u8A08\u8207\u7368\u7ACB\u9867\u554F"],
    strengthsEn: ["Deep systems thinker", "Effortless quiet authority", "Ideal for strategy, design & advisory"],
    strengthsJa: ["\u8907\u96D1\u306A\u69CB\u9020\u3092\u6574\u7406\u3059\u308B\u9AD8\u5EA6\u306A\u30B7\u30B9\u30C6\u30E0\u601D\u8003", "\u58F0\u3092\u8352\u3052\u305A\u3068\u3082\u4E00\u76EE\u7F6E\u304B\u308C\u308B\u9759\u304B\u306A\u5A01\u53B3", "\u7814\u7A76\u30FB\u6226\u7565\u7ACB\u6848\u30FB\u30C7\u30B6\u30A4\u30F3\u30FB\u72EC\u7ACB\u9867\u554F\u306B\u6700\u9069"],
    strengthsKo: ["\uBCF5\uC7A1\uD55C \uAD6C\uC870\uB97C \uAFF0\uB6AB\uB294 \uB6F0\uC5B4\uB09C \uC2DC\uC2A4\uD15C \uC0AC\uACE0", "\uD070\uC18C\uB9AC \uC5C6\uC774\uB3C4 \uC874\uC911\uBC1B\uB294 \uACE0\uC694\uD55C \uCE74\uB9AC\uC2A4\uB9C8", "\uB9AC\uC11C\uCE58\xB7\uC804\uB7B5\xB7\uB514\uC790\uC778\xB7\uB3C5\uB9BD \uC790\uBB38\uC5D0 \uCD5C\uC801\uD654\uB41C \uAE30\uC9C8"],
    blindSpotZh: "\u6709\u6642\u9677\u5165\u904E\u5EA6\u601D\u8FA8\u800C\u5EF6\u5F8C\u884C\u52D5\uFF0C\u7D66\u6BCF\u500B\u6C7A\u5B9A\u8A2D\u4E00\u500B 72 \u5C0F\u6642\u622A\u6B62\u7DDA\u3002",
    blindSpotEn: "Over-analysis can stall execution\u2014set a 72-hour decision deadline.",
    blindSpotJa: "\u601D\u8003\u3092\u6DF1\u3081\u3059\u304E\u3066\u7740\u624B\u304C\u9045\u308C\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002\u91CD\u8981\u306A\u5224\u65AD\u306B\u306F72\u6642\u9593\u306E\u671F\u9650\u3092\u8A2D\u3051\u308B\u3068\u8EFD\u5FEB\u306B\u52D5\u3051\u307E\u3059\u3002",
    blindSpotKo: "\uC0DD\uAC01\uC774 \uAE4A\uC5B4\uC838 \uC2E4\uD589\uC774 \uB2A6\uC5B4\uC9C8 \uB54C\uAC00 \uC788\uC5B4\uC694. \uACB0\uC815\uB9C8\uB2E4 72\uC2DC\uAC04 \uB9C8\uAC10\uC120\uC744 \uC815\uD574\uB450\uBA74 \uCD94\uC9C4\uB825\uC774 \uC0B4\uC544\uB098\uC694.",
    ideal: ["YOWS", "YRWA"],
    clash: "YOWA"
  },
  IRRS: {
    zh: "\u6B78\u96F2\u54F2\u601D\u8005",
    en: "Sanctuary Sage",
    ja: "\u5E30\u96F2\u30BB\u30FC\u30B8\u578B",
    ko: "\uAD6C\uB984 \uCCA0\uD559\uC790\uD615",
    taglineZh: "\u7CBE\u795E\u4E16\u754C\u8C50\u76C8\u3001\u7BC0\u594F\u81EA\u6D3D\uFF0C\u8FFD\u6C42\u81EA\u7531\u5EA6\u8207\u9748\u9B42\u5951\u5408\u52DD\u904E\u76F2\u76EE\u5167\u6372\u3002",
    taglineEn: "Rich inner compass and sovereign pacing\u2014optimizes for autonomy and meaning.",
    taglineJa: "\u8C4A\u304B\u306A\u7CBE\u795E\u4E16\u754C\u3068\u72EC\u81EA\u306E\u7F8E\u610F\u8B58\u3092\u6301\u3064\u8CE2\u8005\u578B\u3002\u7AF6\u4E89\u3088\u308A\u3082\u81EA\u5F8B\u6027\u3068\u6DF1\u3044\u7D0D\u5F97\u611F\u3092\u5927\u5207\u306B\u3057\u307E\u3059\u3002",
    taglineKo: "\uD48D\uC694\uB85C\uC6B4 \uB0B4\uBA74 \uC138\uACC4\uC640 \uACE0\uC720\uD55C \uB9AC\uB4EC\uC744 \uC9C0\uB2CC \uD0C0\uC785\uC774\uC5D0\uC694. \uBB34\uB9AC\uD55C \uACBD\uC7C1\uBCF4\uB2E4 \uC790\uC720\uB3C4\uC640 \uC758\uBBF8 \uC788\uB294 \uBAB0\uC785\uC744 \uC911\uC2DC\uD574\uC694.",
    strengthsZh: ["\u76F4\u89BA\u8207\u5171\u60C5\u6975\u6DF1\uFF0C\u7642\u7652\u529B\u6EFF\u5206", "\u4E0D\u96A8\u6CE2\u9010\u6D41\uFF0C\u4FDD\u6709\u7A00\u7F3A\u7368\u7ACB\u8996\u89D2", "\u5728\u6587\u5316\u3001\u5275\u4F5C\u3001\u8EAB\u5FC3\u8207\u7CBE\u54C1\u9818\u57DF\u5927\u653E\u7570\u5F69"],
    strengthsEn: ["Profound empathy and originality", "Resistant to herd traps", "Thrives in culture, craft & wellness"],
    strengthsJa: ["\u6DF1\u3044\u5171\u611F\u529B\u3068\u5468\u56F2\u3092\u7652\u3084\u3059\u7A4F\u3084\u304B\u306A\u5305\u5BB9\u529B", "\u540C\u8ABF\u5727\u529B\u306B\u6D41\u3055\u308C\u306A\u3044\u5E0C\u5C11\u306A\u72EC\u81EA\u8996\u70B9", "\u6587\u5316\u30FB\u5275\u4F5C\u30FB\u30A6\u30A7\u30EB\u30CD\u30B9\u30FB\u4E0A\u8CEA\u306A\u5C02\u9580\u9818\u57DF\u3067\u958B\u82B1"],
    strengthsKo: ["\uAE4A\uC740 \uACF5\uAC10\uB825\uACFC \uC8FC\uBCC0\uC744 \uD3B8\uC548\uD558\uAC8C \uD558\uB294 \uCE58\uC720 \uC5D0\uB108\uC9C0", "\uC720\uD589\uC5D0 \uD729\uC4F8\uB9AC\uC9C0 \uC54A\uB294 \uB3C5\uCC3D\uC801\uC778 \uC2DC\uC120", "\uBB38\uD654\xB7\uCC3D\uC791\xB7\uC6F0\uB2C8\uC2A4\xB7\uD504\uB9AC\uBBF8\uC5C4 \uBD84\uC57C\uC5D0\uC11C \uBE5B\uB098\uB294 \uC7AC\uB2A5"],
    blindSpotZh: "\u5BB9\u6613\u5FFD\u7565\u73FE\u5BE6\u8AC7\u5224\u7C4C\u78BC\uFF0C\u5EFA\u7ACB\u6E05\u695A\u7684\u6536\u8CBB\u6A19\u6E96\u624D\u80FD\u4FDD\u8B77\u4F60\u7684\u5929\u8CE6\u3002",
    blindSpotEn: "Protect your gift with clear pricing and firm commercial boundaries.",
    blindSpotJa: "\u81EA\u5206\u306E\u624D\u80FD\u3092\u5B89\u304F\u898B\u7A4D\u3082\u308A\u304C\u3061\u3067\u3059\u3002\u660E\u78BA\u306A\u5831\u916C\u57FA\u6E96\u3068\u6761\u4EF6\u8A2D\u5B9A\u304C\u81EA\u7531\u3092\u5B88\u308B\u76FE\u306B\u306A\u308A\u307E\u3059\u3002",
    blindSpotKo: "\uD604\uC2E4\uC801\uC778 \uC870\uAC74 \uD611\uC0C1\uC744 \uC18C\uD640\uD788 \uD558\uAE30 \uC26C\uC6CC\uC694. \uBA85\uD655\uD55C \uAC00\uACA9 \uAE30\uC900\uC744 \uC138\uC6CC\uB450\uC5B4\uC57C \uB0B4 \uC7AC\uB2A5\uC744 \uC624\uB798 \uC9C0\uD0AC \uC218 \uC788\uC5B4\uC694.",
    ideal: ["YOWA", "YOWS"],
    clash: "YORA"
  }
};
function calculateBztiProfile(birth, locale = "zh-hant", unknownHour = false) {
  const bazi = calculateBaZiChart(birth);
  const axis1 = bazi.dayMaster.polarity === "yang" ? "Y" : "I";
  const outputPower = bazi.fiveElements.fire + bazi.fiveElements.wood;
  const resourcePower = bazi.fiveElements.water + bazi.fiveElements.metal + bazi.fiveElements.earth;
  const axis2 = outputPower >= resourcePower * 0.65 ? "O" : "R";
  const wealthDominant = bazi.analysis.favorableElements.includes("metal") || bazi.analysis.favorableElements.includes("earth") || bazi.fiveElements.metal + bazi.fiveElements.earth >= 40;
  const axis3 = wealthDominant ? "W" : "R";
  const pillarsForAxis4 = unknownHour ? bazi.pillars.slice(0, 3) : bazi.pillars;
  const activeBranches = /* @__PURE__ */ new Set(["\u5BC5", "\u7533", "\u5DF3", "\u4EA5", "\u5B50", "\u5348", "\u536F", "\u9149"]);
  const activeCount = pillarsForAxis4.filter((p) => activeBranches.has(p.zhi)).length;
  const axis4 = activeCount >= 2 ? "A" : "S";
  const variantLetter = bazi.analysis.strength === "strong" ? "H" : "F";
  const variantLabelZh = variantLetter === "H" ? "\u4E3B\u5C0E\u5F37\u52E2\u578B (\u8EAB\u5F37)" : "\u501F\u52E2\u9748\u52D5\u578B (\u4E2D\u548C/\u8EAB\u5F31)";
  const variantLabelEn = variantLetter === "H" ? "High-Drive Sovereign" : "Fluid Leverage Tactician";
  const variantLabel = variantLetter === "H" ? pickL(locale, {
    en: variantLabelEn,
    ja: "\u4E3B\u5C0E\u30C9\u30E9\u30A4\u30D6\u578B\uFF08\u8EAB\u65FA\uFF09",
    ko: "\uC8FC\uB3C4 \uCD94\uC9C4\uD615(\uC2E0\uAC15)",
    zh: variantLabelZh
  }) : pickL(locale, {
    en: variantLabelEn,
    ja: "\u67D4\u8EDF\u30EC\u30D0\u30EC\u30C3\u30B8\u578B\uFF08\u4E2D\u548C\u30FB\u8EAB\u5F31\uFF09",
    ko: "\uC720\uC5F0 \uB808\uBC84\uB9AC\uC9C0\uD615(\uC911\uD654\xB7\uC2E0\uC57D)",
    zh: variantLabelZh
  });
  const baseCode16 = `${axis1}${axis2}${axis3}${axis4}`;
  const code = `${baseCode16}-${variantLetter}`;
  const def = BZTI_TABLE[baseCode16] || BZTI_TABLE.YOWA;
  const archetype = pickL(locale, { en: def.en, ja: def.ja, ko: def.ko, zh: def.zh });
  const tagline = pickL(locale, {
    en: def.taglineEn,
    ja: def.taglineJa,
    ko: def.taglineKo,
    zh: def.taglineZh
  });
  const confidencePct = unknownHour ? activeCount === 0 || activeCount === 3 ? 88 : 76 : 100;
  const confidenceNote = unknownHour ? pickL(locale, {
    en: `${confidencePct}% 3-Pillar Stability (Unknown Birth Hour) \u2014 Year, Month & Day pillars already lock your primary archetype; calibrate your birth hour to confirm the 5th axis.`,
    ja: `\u4E09\u67F1\u4E00\u81F4\u5EA6 ${confidencePct}%\uFF08\u51FA\u751F\u6642\u523B\u672A\u5165\u529B\uFF09\u2014 \u5E74\u30FB\u6708\u30FB\u65E5\u306E\u4E09\u67F1\u304B\u3089\u57FA\u672C\u30BF\u30A4\u30D7\u3092\u5224\u5B9A\u3057\u3066\u3044\u307E\u3059\u3002\u6642\u523B\u304C\u5206\u304B\u308B\u3068\u7B2C5\u8EF8\uFF08\u8EAB\u65FA\u30FB\u8EAB\u5F31\uFF09\u307E\u3067100%\u78BA\u5B9A\u3067\u304D\u307E\u3059\u3002`,
    ko: `\uC0BC\uC8FC \uC77C\uCE58\uB3C4 ${confidencePct}%(\uD0DC\uC5B4\uB09C \uC2DC\uAC04 \uBBF8\uC785\uB825) \u2014 \uC5F0\xB7\uC6D4\xB7\uC77C \uC0BC\uC8FC\uB9CC\uC73C\uB85C\uB3C4 \uD575\uC2EC \uC720\uD615\uC774 \uC7A1\uD600\uC694. \uCD9C\uC0DD \uC2DC\uB97C \uC785\uB825\uD558\uBA74 5\uBC88\uC9F8 \uCD95\uAE4C\uC9C0 100% \uC815\uBC00 \uD310\uC815\uB3FC\uC694.`,
    zh: `\u4E09\u67F1\u4E00\u81F4\u5EA6 ${confidencePct}%\uFF08\u672A\u586B\u6642\u8FB0\uFF09\u2014\u2014\u5E74\u3001\u6708\u3001\u65E5\u4E09\u67F1\u5DF2\u9396\u5B9A\u4E3B\u539F\u578B\u65B9\u5411\uFF1B\u82E5\u60F3 100% \u9396\u5B9A\u6642\u67F1\u8207\u7CBE\u6E96\u5927\u904B\uFF0C\u5EFA\u8B70\u642D\u914D\u6642\u8FB0\u6821\u6E96\u5DE5\u5177\u3002`
  }) : pickL(locale, {
    en: "100% Full 4-Pillar Precision (True Solar Time applied).",
    ja: "100% \u56DB\u67F1\u7CBE\u5BC6\u5224\u5B9A\uFF08\u771F\u592A\u967D\u6642\u88DC\u6B63\u3092\u9069\u7528\u6E08\u307F\uFF09\u3002",
    ko: "100% \uC0AC\uC8FC 4\uAE30\uB465 \uC815\uBC00 \uD310\uC815(\uC9C4\uD0DC\uC591\uC2DC \uBCF4\uC815 \uC801\uC6A9).",
    zh: "100% \u5B8C\u6574\u56DB\u67F1\u7CBE\u7B97\uFF08\u5DF2\u5957\u7528\u771F\u592A\u967D\u6642\u6821\u6B63\uFF09\u3002"
  });
  const dmElLoc = localizeFiveElement(locale, bazi.dayMaster.element);
  const polarityLoc = bazi.dayMaster.polarity === "yang" ? pickL(locale, { en: "Yang", ja: "\u967D", ko: "\uC591", zh: "\u967D" }) : pickL(locale, { en: "Yin", ja: "\u9670", ko: "\uC74C", zh: "\u9670" });
  const dmLabel = `${bazi.dayMaster.stem}${dmElLoc}\uFF08${polarityLoc}\uFF09`;
  const keyword2027 = bazi.analysis.favorableElements.includes("fire") || bazi.analysis.favorableElements.includes("earth") ? pickL(locale, {
    en: "2027 Ding-Wei Breakout & Pricing Power",
    ja: "2027\u5E74\u4E01\u672A\u30FB\u98DB\u8E8D\u3068\u8A55\u4FA1\u4E0A\u6607\u306E\u5E74",
    ko: "2027 \uC815\uBBF8\uB144 \uB3C4\uC57D\xB7\uBAB8\uAC12 \uC0C1\uC2B9\uAE30",
    zh: "2027 \u4E01\u672A\u706B\u571F\u8B77\u822A\u30FB\u8EAB\u50F9\u62AC\u5347\u5E74"
  }) : pickL(locale, {
    en: "2027 Ding-Wei Consolidation & Precision Pivot",
    ja: "2027\u5E74\u4E01\u672A\u30FB\u57FA\u76E4\u5F37\u5316\u3068\u7CBE\u5BC6\u30B7\u30D5\u30C8\u306E\u5E74",
    ko: "2027 \uC815\uBBF8\uB144 \uB0B4\uC2E4 \uB2E4\uC9C0\uAE30\xB7\uC815\uBC00 \uC804\uD658\uAE30",
    zh: "2027 \u4E01\u672A\u84C4\u529B\u8F49\u578B\u30FB\u4EE5\u7A69\u5236\u52DD\u5E74"
  });
  const axes = [
    {
      axisLabel: pickL(locale, {
        en: "1. Core Polarity",
        ja: "1. \u65E5\u5E72\u306E\u9670\u967D\u30A8\u30CD\u30EB\u30AE\u30FC",
        ko: "1. \uC77C\uAC04 \uC74C\uC591 \uC5D0\uB108\uC9C0",
        zh: "1. \u65E5\u4E3B\u9670\u967D\u9A45\u52D5"
      }),
      letter: axis1,
      poleLabel: axis1 === "Y" ? pickL(locale, { en: "Yang \xB7 Outward", ja: "\u967D\u5E72\u30FB\u958B\u62D3\u5916\u5411", ko: "\uC591\uAC04\xB7\uC678\uD5A5 \uAC1C\uCC99", zh: "\u967D\u5E72\u5916\u986F\u958B\u62D3" }) : pickL(locale, { en: "Yin \xB7 Nuanced", ja: "\u9670\u5E72\u30FB\u7E4A\u7D30\u6D78\u900F", ko: "\uC74C\uAC04\xB7\uC12C\uC138 \uCE68\uD22C", zh: "\u9670\u5E72\u5167\u6582\u6EF2\u900F" }),
      evidence: `${bazi.dayMaster.stem} (${dmElLoc})`
    },
    {
      axisLabel: pickL(locale, {
        en: "2. Energy Mode",
        ja: "2. \u4E94\u884C\u30A2\u30A6\u30C8\u30D7\u30C3\u30C8\u8EF8",
        ko: "2. \uC624\uD589 \uCD9C\uB825 \uBAA8\uB4DC",
        zh: "2. \u80FD\u91CF\u8F38\u51FA\u6A21\u5F0F"
      }),
      letter: axis2,
      poleLabel: axis2 === "O" ? pickL(locale, { en: "Output \xB7 Expressive", ja: "\u8868\u73FE\u30FB\u767A\u4FE1\u30C9\u30E9\u30A4\u30D6", ko: "\uC2DD\uC0C1\xB7\uD45C\uD604 \uBC1C\uC0B0\uD615", zh: "\u98DF\u50B7\u5916\u653E\u5275\u4F5C" }) : pickL(locale, { en: "Resource \xB7 Reflective", ja: "\u84C4\u7A4D\u30FB\u5185\u7701\u30A4\u30F3\u30D7\u30C3\u30C8", ko: "\uC778\uBE44\xB7\uCD95\uC801 \uD1B5\uD569\uD615", zh: "\u5370\u6BD4\u6C88\u6FB1\u6574\u5408" }),
      evidence: pickL(locale, {
        en: `Wood/Fire ${outputPower}% \xB7 Metal/Water/Earth ${resourcePower}%`,
        ja: `\u6728\u706B ${outputPower}% \xB7 \u91D1\u6C34\u571F ${resourcePower}%`,
        ko: `\uBAA9\xB7\uD654 ${outputPower}% \xB7 \uAE08\xB7\uC218\xB7\uD1A0 ${resourcePower}%`,
        zh: `\u6728\u706B ${outputPower}% \xB7 \u91D1\u6C34\u571F ${resourcePower}%`
      })
    },
    {
      axisLabel: pickL(locale, {
        en: "3. Ambition Lens",
        ja: "3. \u6210\u679C\u30EC\u30D0\u30EC\u30C3\u30B8\u8EF8",
        ko: "3. \uC131\uCDE8 \uB808\uBC84\uB9AC\uC9C0 \uCD95",
        zh: "3. \u6210\u5C31\u69D3\u687F\u6838\u5FC3"
      }),
      letter: axis3,
      poleLabel: axis3 === "W" ? pickL(locale, { en: "Wealth \xB7 Commercial", ja: "\u8CA1\u661F\u30FB\u5B9F\u5229\u3068\u6210\u679C\u91CD\u8996", ko: "\uC7AC\uC131\xB7\uC131\uACFC\xB7\uC2E4\uB9AC \uC911\uC2EC", zh: "\u8CA1\u661F\u7D50\u679C\u5C0E\u5411" }) : pickL(locale, { en: "Rule \xB7 Authority", ja: "\u5B98\u661F\u30FB\u79E9\u5E8F\u3068\u5F71\u97FF\u529B\u91CD\u8996", ko: "\uAD00\uC131\xB7\uC9C8\uC11C\xB7\uC601\uD5A5\uB825 \uC911\uC2EC", zh: "\u5B98\u6BBA\u79E9\u5E8F\u8207\u5F71\u97FF\u529B" }),
      evidence: bazi.analysis.patternName
    },
    {
      axisLabel: pickL(locale, {
        en: "4. Action Rhythm",
        ja: "4. \u5730\u652F\u306E\u884C\u52D5\u30EA\u30BA\u30E0",
        ko: "4. \uC9C0\uC9C0 \uD589\uB3D9 \uB9AC\uB4EC",
        zh: "4. \u5730\u652F\u884C\u52D5\u7BC0\u594F"
      }),
      letter: axis4,
      poleLabel: axis4 === "A" ? pickL(locale, { en: "Active \xB7 Kinetic", ja: "\u6A5F\u52D5\u30FB\u5909\u5316\u30B9\u30D4\u30FC\u30C9\u578B", ko: "\uC5ED\uB9C8\xB7\uB3C4\uD654 \uAE30\uB3D9\uD615", zh: "\u9A5B\u99AC\u6843\u82B1\u5FEB\u7BC0\u594F" }) : pickL(locale, { en: "Steady \xB7 Grounded", ja: "\u5805\u5B9F\u30FB\u9577\u671F\u5B9A\u7740\u578B", ko: "\uC0AC\uACE0\xB7\uC548\uC815 \uC7A5\uAE30\uD615", zh: "\u56DB\u5EAB\u6C89\u7A69\u9577\u7DDA\u6D3E" }),
      evidence: pillarsForAxis4.map((p) => p.zhi).join(" \xB7 ")
    },
    {
      axisLabel: pickL(locale, {
        en: "5. Power Engine",
        ja: "5. \u8EAB\u65FA\u30FB\u8EAB\u5F31\u30A8\u30F3\u30B8\u30F3",
        ko: "5. \uC2E0\uAC15\xB7\uC2E0\uC57D \uC5D4\uC9C4",
        zh: "5. \u8EAB\u5F37\u8EAB\u5F31\u5F15\u64CE"
      }),
      letter: variantLetter,
      poleLabel: variantLabel,
      evidence: `${pickL(locale, { en: "Support", ja: "\u65E5\u5E72\u30B5\u30DD\u30FC\u30C8\u7387", ko: "\uC77C\uAC04 \uBD80\uC870\uB3C4", zh: "\u5E6B\u6276\u5EA6" })} ${bazi.analysis.supportPct}%`
    }
  ];
  const strengths = locale === "en" ? def.strengthsEn : locale === "ja" ? def.strengthsJa : locale === "ko" ? def.strengthsKo : def.strengthsZh;
  const blindSpot = pickL(locale, {
    en: def.blindSpotEn,
    ja: def.blindSpotJa,
    ko: def.blindSpotKo,
    zh: def.blindSpotZh
  });
  const idealPartnerCodes = def.ideal.map((c) => `${c}-${variantLetter === "H" ? "F" : "H"}`);
  const shareText = pickL(locale, {
    en: `My SolisChart BZTI (32-Type) is ${code} (${def.en} \xB7 ${variantLabelEn}) \u2014 Day Master ${bazi.dayMaster.stem} \xB7 ${keyword2027}. Find yours at solischart.com/bzti`,
    ja: `\u79C1\u306ESolisChart BZTI\u56DB\u67F1\u63A8\u547D32\u30BF\u30A4\u30D7\u306F\u3010${code}\u30FB${def.ja}\uFF08${variantLabel}\uFF09\u3011\u3067\u3057\u305F\uFF01\u65E5\u5E72${bazi.dayMaster.stem}${dmElLoc}\uFF5C${def.taglineJa} \u{1F449} solischart.com/ja/bzti`,
    ko: `\uB0B4 SolisChart BZTI \uC0AC\uC8FC 32\uC720\uD615\uC740 \u3010${code} \xB7 ${def.ko}(${variantLabel})\u3011! \uC77C\uAC04 ${bazi.dayMaster.stem}${dmElLoc}\uFF5C${def.taglineKo} \u{1F449} solischart.com/ko/bzti`,
    zh: `\u6211\u7684 SolisChart \u516B\u5B57 32 \u578B\u4EBA\u683C BZTI \u662F\u3010${code} \xB7 ${def.zh}\uFF08${variantLabelZh}\uFF09\u3011\uFF01\u65E5\u4E3B${bazi.dayMaster.stem}${dmElLoc}\uFF5C${def.taglineZh} \u{1F449} solischart.com/zh-hans/bzti`
  });
  return {
    engineVersion: "solis-bzti-2.0.0 (shunshi-bazi-core 32-Type Mapping + Unknown-Hour Confidence)",
    code,
    baseCode16,
    variantLetter,
    variantLabel,
    variantLabelZh,
    variantLabelEn,
    totalArchetypes: 32,
    unknownHour,
    confidencePct,
    confidenceNote,
    archetype,
    archetypeZh: def.zh,
    archetypeEn: def.en,
    tagline,
    taglineZh: def.taglineZh,
    taglineEn: def.taglineEn,
    dayMasterLabel: dmLabel,
    patternName: bazi.analysis.patternName,
    favorableElements: bazi.analysis.favorableElements,
    axes,
    strengths,
    blindSpot,
    idealPartnerCodes,
    clashCode: `${def.clash}-${variantLetter}`,
    keyword2027,
    shareText,
    curiosityHook: pickL(locale, {
      en: `Your 32-type ${code} (${def.en}) chart carries a hidden 2027 blind spot plus 2 ideal partner codes (${idealPartnerCodes.join(" & ")}). Unlock your tailored 32-type career, wealth & relationship playbook (20 pts).`,
      ja: `\u3042\u306A\u305F\u306E32\u30BF\u30A4\u30D7\u3010${code}\u30FB${def.ja}\u3011\u306B\u306F\u30012027\u5E74\u306B\u6CE8\u610F\u3057\u305F\u3044\u843D\u3068\u3057\u7A74\u3068\u3001\u6700\u3082\u76F8\u4E57\u52B9\u679C\u3092\u751F\u3080\u76F8\u68D2\u30B3\u30FC\u30C9\uFF08${idealPartnerCodes.join(" / ")}\uFF09\u304C\u793A\u3055\u308C\u3066\u3044\u307E\u3059\u3002\u4ED5\u4E8B\u30FB\u91D1\u904B\u30FB\u604B\u611B\u306E\u8A73\u7D30\u30D7\u30EC\u30A4\u30D6\u30C3\u30AF\uFF0820\u30DD\u30A4\u30F3\u30C8\uFF09\u3092\u958B\u3044\u3066\u307F\u307E\u3057\u3087\u3046\u3002`,
      ko: `\uB098\uC758 32\uC720\uD615 \u3010${code} \xB7 ${def.ko}\u3011\uC5D0\uB294 2027\uB144\uC5D0 \uAF2D \uD53C\uD574\uC57C \uD560 \uB9F9\uC810\uACFC \uAC00\uC7A5 \uC798 \uB9DE\uB294 \uC18C\uC6B8 \uD30C\uD2B8\uB108 \uCF54\uB4DC(${idealPartnerCodes.join(" / ")})\uAC00 \uB2F4\uACA8 \uC788\uC5B4\uC694. \uB9DE\uCDA4 \uCEE4\uB9AC\uC5B4\xB7\uC7AC\uBB3C\xB7\uC5F0\uC560 \uC2EC\uCE35 \uAC00\uC774\uB4DC(20\uD3EC\uC778\uD2B8)\uB97C \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
      zh: `\u4F60\u7684 32 \u578B\u4EBA\u683C\u3010${code} \xB7 ${def.zh}\u3011\u5728 2027 \u5E74\u85CF\u8457\u4E00\u500B\u6700\u5BB9\u6613\u6D88\u8017\u8CA1\u5EAB\u7684\u76F2\u9EDE\uFF0C\u800C\u8207\u4F60\u6700\u4E92\u88DC\u7684\u9748\u9B42\u642D\u6A94\u4EE3\u78BC\u662F ${idealPartnerCodes.join(" / ")}\u2014\u2014\u89E3\u9396\u5C08\u5C6C 32 \u578B\u4EBA\u683C\u6DF1\u5EA6\u4E8B\u696D\u3001\u611F\u60C5\u8207 2027 \u7834\u5C40\u624B\u518A\uFF0820 \u9EDE\uFF09\uFF01`
    })
  };
}

// ../../src/lib/engines/almanac-folk.ts
import { Solar as Solar4 } from "lunar-typescript";
var DIR_MAP = {
  \u6B63\u5317: { en: "North", ja: "\u5317", ko: "\uC815\uBD81", zh: "\u6B63\u5317" },
  \u6B63\u5357: { en: "South", ja: "\u5357", ko: "\uC815\uB0A8", zh: "\u6B63\u5357" },
  \u6B63\u4E1C: { en: "East", ja: "\u6771", ko: "\uC815\uB3D9", zh: "\u6B63\u6771" },
  \u6B63\u6771: { en: "East", ja: "\u6771", ko: "\uC815\uB3D9", zh: "\u6B63\u6771" },
  \u6B63\u897F: { en: "West", ja: "\u897F", ko: "\uC815\uC11C", zh: "\u6B63\u897F" },
  \u4E1C\u5317: { en: "Northeast", ja: "\u5317\u6771", ko: "\uBD81\uB3D9", zh: "\u6771\u5317" },
  \u6771\u5317: { en: "Northeast", ja: "\u5317\u6771", ko: "\uBD81\uB3D9", zh: "\u6771\u5317" },
  \u4E1C\u5357: { en: "Southeast", ja: "\u5357\u6771", ko: "\uB0A8\uB3D9", zh: "\u6771\u5357" },
  \u6771\u5357: { en: "Southeast", ja: "\u5357\u6771", ko: "\uB0A8\uB3D9", zh: "\u6771\u5357" },
  \u897F\u5317: { en: "Northwest", ja: "\u5317\u897F", ko: "\uBD81\uC11C", zh: "\u897F\u5317" },
  \u897F\u5357: { en: "Southwest", ja: "\u5357\u897F", ko: "\uB0A8\uC11C", zh: "\u897F\u5357" },
  \u5317: { en: "North", ja: "\u5317", ko: "\uBD81", zh: "\u5317" },
  \u5357: { en: "South", ja: "\u5357", ko: "\uB0A8", zh: "\u5357" },
  \u4E1C: { en: "East", ja: "\u6771", ko: "\uB3D9", zh: "\u6771" },
  \u6771: { en: "East", ja: "\u6771", ko: "\uB3D9", zh: "\u6771" },
  \u897F: { en: "West", ja: "\u897F", ko: "\uC11C", zh: "\u897F" }
};
var ALMANAC_ACT_MAP = {
  \u5AC1\u5A36: { en: "Wedding", ja: "\u5A5A\u59FB\u30FB\u5165\u7C4D", ko: "\uD63C\uB840\xB7\uACB0\uD63C", zh: "\u5AC1\u5A36" },
  \u7EB3\u91C7: { en: "Betrothal", ja: "\u7D50\u7D0D", ko: "\uB0A9\uCC44\xB7\uCCAD\uD63C", zh: "\u7D0D\u91C7" },
  \u8BA2\u76DF: { en: "Engagement", ja: "\u5A5A\u7D04", ko: "\uC57D\uD63C", zh: "\u8A02\u76DF" },
  \u5165\u5B85: { en: "Move-In", ja: "\u65B0\u5C45\u5165\u5C45", ko: "\uC785\uC8FC\xB7\uC774\uC0AC", zh: "\u5165\u5B85" },
  \u79FB\u5F99: { en: "Relocation", ja: "\u5F15\u3063\u8D8A\u3057", ko: "\uC774\uC0AC", zh: "\u79FB\u5F99" },
  \u5B89\u5E8A: { en: "Set Bed", ja: "\u5BDD\u5177\u8A2D\u7F6E", ko: "\uC548\uC0C1(\uCE68\uB300 \uBC30\uCE58)", zh: "\u5B89\u5E8A" },
  \u5F00\u5E02: { en: "Grand Opening", ja: "\u958B\u696D\u30FB\u958B\u5E97", ko: "\uAC1C\uC5C5\xB7\uC624\uD508", zh: "\u958B\u5E02" },
  \u7ACB\u5238: { en: "Sign Contract", ja: "\u5951\u7D04\u7DE0\u7D50", ko: "\uACC4\uC57D \uCCB4\uACB0", zh: "\u7ACB\u5238" },
  \u4EA4\u6613: { en: "Trade / Deal", ja: "\u53D6\u5F15\u30FB\u5546\u8AC7", ko: "\uAC70\uB798\xB7\uB9E4\uB9E4", zh: "\u4EA4\u6613" },
  \u7EB3\u8D22: { en: "Receive Wealth", ja: "\u91D1\u92AD\u53D7\u9818\u30FB\u96C6\u91D1", ko: "\uC7AC\uBB3C \uC218\uB0A9", zh: "\u7D0D\u8CA1" },
  \u7B7E\u7EA6: { en: "Signing", ja: "\u8ABF\u5370\u30FB\u5951\u7D04", ko: "\uACC4\uC57D \uC11C\uBA85", zh: "\u7C3D\u7D04" },
  \u8D74\u4EFB: { en: "Start Role", ja: "\u7740\u4EFB\u30FB\u5165\u793E", ko: "\uCDE8\uC784\xB7\uBD80\uC784", zh: "\u8D74\u4EFB" },
  \u51FA\u884C: { en: "Travel", ja: "\u5916\u51FA\u30FB\u65C5\u884C", ko: "\uC5EC\uD589\xB7\uCD9C\uD589", zh: "\u51FA\u884C" },
  \u52A8\u571F: { en: "Groundbreaking", ja: "\u7740\u5DE5\u30FB\u52D5\u571F", ko: "\uB3D9\uD1A0\xB7\uCC29\uACF5", zh: "\u52D5\u571F" },
  \u7948\u798F: { en: "Prayers", ja: "\u7948\u9858\u30FB\u53C2\u62DD", ko: "\uAE30\uBCF5\xB7\uAE30\uB3C4", zh: "\u7948\u798F" },
  \u796D\u7940: { en: "Offerings", ja: "\u796D\u7940\u30FB\u4F9B\u990A", ko: "\uC81C\uC0AC\xB7\uC81C\uB840", zh: "\u796D\u7940" },
  \u4FEE\u9020: { en: "Renovation", ja: "\u4FEE\u7E55\u30FB\u6539\u88C5", ko: "\uC218\uB9AC\xB7\uAC1C\uC870", zh: "\u4FEE\u9020" },
  \u7834\u571F: { en: "Excavation", ja: "\u7834\u571F", ko: "\uD30C\uD1A0", zh: "\u7834\u571F" },
  \u5B89\u846C: { en: "Burial", ja: "\u57CB\u846C", ko: "\uC548\uC7A5", zh: "\u5B89\u846C" },
  \u8BCD\u8BBC: { en: "Litigation", ja: "\u8A34\u8A1F", ko: "\uC18C\uC1A1", zh: "\u8A5E\u8A1F" },
  \u5F00\u4ED3: { en: "Open Granary", ja: "\u51FA\u5EAB\u30FB\u51FA\u8377", ko: "\uCC3D\uACE0 \uAC1C\uBC29", zh: "\u958B\u5009" },
  \u88C1\u8863: { en: "Tailoring", ja: "\u8863\u66FF\u3048\u30FB\u65B0\u8ABF", ko: "\uC637 \uB9C8\uB984\uC9C8", zh: "\u88C1\u8863" },
  \u6C90\u6D74: { en: "Cleansing", ja: "\u6C90\u6D74\u30FB\u8EAB\u652F\u5EA6", ko: "\uBAA9\uC695\uC7AC\uACC4", zh: "\u6C90\u6D74" },
  \u7406\u53D1: { en: "Haircut", ja: "\u6563\u9AEA", ko: "\uC774\uBC1C", zh: "\u7406\u9AEE" },
  \u6C42\u55E3: { en: "Fertility Prayer", ja: "\u5B50\u5B9D\u7948\u9858", ko: "\uB4DD\uB0A8\xB7\uC790\uC190 \uAE30\uC6D0", zh: "\u6C42\u55E3" },
  \u89E3\u9664: { en: "Purification", ja: "\u5384\u6255\u3044\u30FB\u6574\u7406", ko: "\uC561\uB9C9\uC774\xB7\uC815\uB9AC", zh: "\u89E3\u9664" },
  \u6C42\u533B: { en: "Medical Visit", ja: "\u53D7\u8A3A", ko: "\uC9C4\uB8CC\xB7\uCE58\uB8CC", zh: "\u6C42\u91AB" },
  \u6CBB\u75C5: { en: "Treatment", ja: "\u7642\u990A\u30FB\u6CBB\u7642", ko: "\uBCD1 \uCE58\uB8CC", zh: "\u6CBB\u75C5" },
  \u585E\u7A74: { en: "Seal Gaps", ja: "\u88DC\u4FEE\u30FB\u585E\u7A74", ko: "\uD2C8 \uBCF4\uC218", zh: "\u585E\u7A74" },
  \u4F5C\u7076: { en: "Install Stove", ja: "\u53F0\u6240\u8A2D\u7F6E", ko: "\uC8FC\uBC29\xB7\uD654\uB355 \uC124\uCE58", zh: "\u4F5C\u7076" },
  \u7AD6\u67F1: { en: "Raise Pillars", ja: "\u7ACB\u67F1", ko: "\uAE30\uB465 \uC138\uC6B0\uAE30", zh: "\u8C4E\u67F1" },
  \u4E0A\u6881: { en: "Raise Beam", ja: "\u4E0A\u68DF", ko: "\uC0C1\uB7C9", zh: "\u4E0A\u6A11" },
  \u5408\u5E10: { en: "Hang Curtains", ja: "\u8A2D\u3048\u30FB\u6E96\u5099", ko: "\uC7A5\uB9C9 \uC124\uCE58", zh: "\u5408\u5E33" },
  \u51A0\u7B04: { en: "Coming of Age", ja: "\u6210\u4EBA\u5100\u793C", ko: "\uC131\uB144\uB840", zh: "\u51A0\u7B04" },
  \u8FDB\u4EBA\u53E3: { en: "Add Household", ja: "\u5897\u54E1\u30FB\u63A1\u7528", ko: "\uC0C8 \uC2DD\uAD6C \uB9DE\uC774", zh: "\u9032\u4EBA\u53E3" },
  \u683D\u79CD: { en: "Planting", ja: "\u690D\u683D\u30FB\u7A2E\u307E\u304D", ko: "\uD30C\uC885\xB7\uC2DD\uBAA9", zh: "\u683D\u7A2E" },
  \u7267\u517B: { en: "Tending", ja: "\u98FC\u80B2", ko: "\uAC00\uCD95 \uB3CC\uBD04", zh: "\u7267\u990A" },
  \u7EB3\u755C: { en: "Acquire Livestock", ja: "\u5BB6\u755C\u8CFC\u5165", ko: "\uAC00\uCD95 \uB4E4\uC784", zh: "\u7D0D\u755C" },
  \u626B\u820D: { en: "House Cleaning", ja: "\u5927\u6383\u9664", ko: "\uC9D1 \uCCAD\uC18C", zh: "\u6383\u820D" },
  \u4F1A\u4EB2\u53CB: { en: "Gatherings", ja: "\u89AA\u4EA4\u30FB\u4F1A\u98DF", ko: "\uC9C0\uC778 \uBAA8\uC784", zh: "\u6703\u89AA\u53CB" },
  \u65C5\u6E38: { en: "Tourism", ja: "\u65C5\u884C", ko: "\uC5EC\uD589", zh: "\u65C5\u904A" },
  \u7ECF\u7EDC: { en: "Bodywork", ja: "\u65BD\u8853\u30FB\u30B1\u30A2", ko: "\uACBD\uB77D\xB7\uAC74\uAC15\uAD00\uB9AC", zh: "\u7D93\u7D61" },
  \u51FA\u706B: { en: "Move Hearth", ja: "\u706B\u79FB\u3057", ko: "\uC774\uD654(\uBD88 \uC62E\uAE40)", zh: "\u51FA\u706B" },
  \u62C6\u5378: { en: "Demolition", ja: "\u89E3\u4F53\u30FB\u64A4\u53BB", ko: "\uCCA0\uAC70", zh: "\u62C6\u5378" },
  \u4F10\u6728: { en: "Logging", ja: "\u4F10\u63A1", ko: "\uBC8C\uBAA9", zh: "\u4F10\u6728" },
  \u5F00\u5149: { en: "Consecration", ja: "\u958B\u773C\u4F9B\u990A", ko: "\uAC1C\uAD11 \uC758\uC2DD", zh: "\u958B\u5149" },
  \u658B\u91AE: { en: "Ritual", ja: "\u658E\u91AE\u30FB\u6CD5\u8981", ko: "\uC7AC\uCD08\xB7\uAE30\uB3C4", zh: "\u9F4B\u91AE" },
  \u916C\u795E: { en: "Thanksgiving", ja: "\u304A\u793C\u53C2\u308A", ko: "\uAC10\uC0AC \uC81C\uB840", zh: "\u916C\u795E" },
  \u6302\u533E: { en: "Hang Signboard", ja: "\u770B\u677F\u63B2\u51FA", ko: "\uD604\uD310 \uAC78\uAE30", zh: "\u639B\u533E" },
  \u7ACB\u7891: { en: "Set Monument", ja: "\u5EFA\u7891", ko: "\uBE44\uC11D \uC138\uC6B0\uAE30", zh: "\u7ACB\u7891" },
  \u5B89\u673A\u68B0: { en: "Install Machinery", ja: "\u8A2D\u5099\u636E\u4ED8", ko: "\uAE30\uACC4 \uC124\uCE58", zh: "\u5B89\u6A5F\u68B0" },
  \u7F6E\u4EA7: { en: "Acquire Property", ja: "\u8CC7\u7523\u53D6\u5F97", ko: "\uBD80\uB3D9\uC0B0 \uCDE8\uB4DD", zh: "\u7F6E\u7522" },
  \u6398\u4E95: { en: "Dig Well", ja: "\u4E95\u6238\u6398\u308A", ko: "\uC6B0\uBB3C \uD30C\uAE30", zh: "\u6398\u4E95" },
  \u9488\u7078: { en: "Acupuncture", ja: "\u937C\u7078", ko: "\uCE68\uAD6C \uCE58\uB8CC", zh: "\u91DD\u7078" },
  \u4F59\u4E8B\u52FF\u53D6: { en: "Avoid Other Matters", ja: "\u305D\u306E\u4ED6\u306F\u63A7\u3048\u3081\u306B", ko: "\uAE30\uD0C0 \uC77C\uC740 \uC0BC\uAC10", zh: "\u9918\u4E8B\u52FF\u53D6" },
  \u8BF8\u4E8B\u4E0D\u5B9C: { en: "Rest & Defer", ja: "\u8AF8\u4E8B\u63A7\u3048\u3081\u63A8\u5968", ko: "\uD070 \uC77C\uC740 \uBBF8\uB8F8 \uAD8C\uC7A5", zh: "\u8AF8\u4E8B\u4E0D\u5B9C" },
  \u5F00\u751F\u575F: { en: "Prepare Tomb", ja: "\u5BFF\u9675\u9020\u55B6", ko: "\uBB18\uC5ED \uC870\uC131", zh: "\u958B\u751F\u58B3" },
  \u884C\u4E27: { en: "Funeral", ja: "\u846C\u5100", ko: "\uC7A5\uB840", zh: "\u884C\u55AA" },
  \u63A2\u75C5: { en: "Sick Visit", ja: "\u898B\u821E\u3044", ko: "\uBCD1\uBB38\uC548", zh: "\u63A2\u75C5" },
  \u5B89\u95E8: { en: "Install Door", ja: "\u9580\u6249\u8A2D\u7F6E", ko: "\uB300\uBB38 \uC124\uCE58", zh: "\u5B89\u9580" },
  \u4FEE\u575F: { en: "Repair Tomb", ja: "\u5893\u6240\u4FEE\u7E55", ko: "\uBB18\uC18C \uBCF4\uC218", zh: "\u4FEE\u58B3" },
  \u542F\u94BB: { en: "Exhumation", ja: "\u6539\u846C\u6E96\u5099", ko: "\uAC1C\uC7A5 \uC900\uBE44", zh: "\u555F\u947D" },
  \u8C22\u571F: { en: "Earth Thanks", ja: "\u8B1D\u571F\u796D", ko: "\uC0AC\uD1A0\uC81C", zh: "\u8B1D\u571F" },
  \u79FB\u67E9: { en: "Move Coffin", ja: "\u51FA\u68FA", ko: "\uC774\uAD6C", zh: "\u79FB\u67E9" },
  \u6210\u670D: { en: "Mourning Wear", ja: "\u6210\u670D", ko: "\uC131\uBCF5", zh: "\u6210\u670D" },
  \u9664\u670D: { en: "End Mourning", ja: "\u5FCC\u660E\u3051", ko: "\uD0C8\uC0C1", zh: "\u9664\u670D" }
};
function localizeDir(locale, raw) {
  const entry = DIR_MAP[raw];
  return entry ? pickL(locale, entry) : raw;
}
function localizeAct(locale, raw) {
  const entry = ALMANAC_ACT_MAP[raw];
  return entry ? pickL(locale, entry) : raw;
}
var ZODIAC_LIST = [
  { zh: "\u9F20", en: "Rat", ja: "\u5B50\uFF08\u306D\u305A\u307F\uFF09", ko: "\uC950\uB760", branch: "\u5B50" },
  { zh: "\u725B", en: "Ox", ja: "\u4E11\uFF08\u3046\u3057\uFF09", ko: "\uC18C\uB760", branch: "\u4E11" },
  { zh: "\u864E", en: "Tiger", ja: "\u5BC5\uFF08\u3068\u3089\uFF09", ko: "\uD638\uB791\uC774\uB760", branch: "\u5BC5" },
  { zh: "\u5154", en: "Rabbit", ja: "\u536F\uFF08\u3046\u3055\u304E\uFF09", ko: "\uD1A0\uB07C\uB760", branch: "\u536F" },
  { zh: "\u9F8D", en: "Dragon", ja: "\u8FB0\uFF08\u305F\u3064\uFF09", ko: "\uC6A9\uB760", branch: "\u8FB0" },
  { zh: "\u86C7", en: "Snake", ja: "\u5DF3\uFF08\u3078\u3073\uFF09", ko: "\uBC40\uB760", branch: "\u5DF3" },
  { zh: "\u99AC", en: "Horse", ja: "\u5348\uFF08\u3046\u307E\uFF09", ko: "\uB9D0\uB760", branch: "\u5348" },
  { zh: "\u7F8A", en: "Goat", ja: "\u672A\uFF08\u3072\u3064\u3058\uFF09", ko: "\uC591\uB760", branch: "\u672A" },
  { zh: "\u7334", en: "Monkey", ja: "\u7533\uFF08\u3055\u308B\uFF09", ko: "\uC6D0\uC22D\uC774\uB760", branch: "\u7533" },
  { zh: "\u96DE", en: "Rooster", ja: "\u9149\uFF08\u3068\u308A\uFF09", ko: "\uB2ED\uB760", branch: "\u9149" },
  { zh: "\u72D7", en: "Dog", ja: "\u620C\uFF08\u3044\u306C\uFF09", ko: "\uAC1C\uB760", branch: "\u620C" },
  { zh: "\u8C6C", en: "Pig", ja: "\u4EA5\uFF08\u3044\u306E\u3057\u3057\uFF09", ko: "\uB3FC\uC9C0\uB760", branch: "\u4EA5" }
];
function getHuangliDay(dateStr, purpose = "opening", locale = "zh-hant") {
  const [y, m, d] = dateStr.split("-").map(Number);
  const solar = Solar4.fromYmd(y || 2026, m || 12, d || 24);
  const lunar = solar.getLunar();
  const purposeKeywords = {
    wedding: ["\u5AC1\u5A36", "\u7EB3\u91C7", "\u8BA2\u76DF"],
    moving: ["\u5165\u5B85", "\u79FB\u5F99", "\u5B89\u5E8A"],
    opening: ["\u5F00\u5E02", "\u7ACB\u5238", "\u4EA4\u6613", "\u7EB3\u8D22"],
    signing: ["\u7ACB\u5238", "\u4EA4\u6613", "\u7B7E\u7EA6", "\u8D74\u4EFB"]
  };
  const targetKws = purposeKeywords[purpose];
  const auspiciousWindows = [];
  for (let offset = 0; offset < 35 && auspiciousWindows.length < 6; offset++) {
    const nxt = solar.next(offset);
    const nl = nxt.getLunar();
    const yiList = nl.getDayYi();
    const matched = yiList.filter((item) => targetKws.some((kw) => item.includes(kw)));
    if (matched.length > 0) {
      const mNum = Math.abs(nl.getMonth());
      const dNum = nl.getDay();
      auspiciousWindows.push({
        date: nxt.toYmd(),
        lunar: pickL(locale, {
          en: `Lunar ${mNum}/${dNum}`,
          ja: `\u65E7\u66A6${mNum}\u6708${dNum}\u65E5`,
          ko: `\uC74C\uB825 ${mNum}\uC6D4 ${dNum}\uC77C`,
          zh: `${nl.getMonthInChinese()}\u6708${nl.getDayInChinese()}`
        }),
        ganZhi: nl.getDayInGanZhi(),
        reason: matched.map((item) => localizeAct(locale, item)).join(" \xB7 ")
      });
    }
  }
  const lMonthNum = Math.abs(lunar.getMonth());
  const lDayNum = lunar.getDay();
  const shaLoc = localizeDir(locale, lunar.getDaySha());
  const luckRaw = lunar.getDayTianShenLuck();
  const luckLoc = luckRaw === "\u5409" ? pickL(locale, { en: "Auspicious", ja: "\u5409", ko: "\uAE38", zh: "\u5409" }) : pickL(locale, { en: "Caution", ja: "\u51F6", ko: "\uD749", zh: "\u51F6" });
  return {
    engineVersion: "solis-huangli-1.0.0 (lunar-typescript Imperial Almanac)",
    solarDate: solar.toYmd(),
    lunarDate: pickL(locale, {
      en: `Lunar Year ${lunar.getYear()} \xB7 Month ${lMonthNum}, Day ${lDayNum}`,
      ja: `\u65E7\u66A6 ${lunar.getYear()}\u5E74 ${lMonthNum}\u6708${lDayNum}\u65E5`,
      ko: `\uC74C\uB825 ${lunar.getYear()}\uB144 ${lMonthNum}\uC6D4 ${lDayNum}\uC77C`,
      zh: `${lunar.getYearInChinese()}\u5E74 ${lunar.getMonthInChinese()}\u6708${lunar.getDayInChinese()}`
    }),
    ganZhiDate: pickL(locale, {
      en: `${lunar.getYearInGanZhi()} Yr \xB7 ${lunar.getMonthInGanZhi()} Mo \xB7 ${lunar.getDayInGanZhi()} Day`,
      ja: `${lunar.getYearInGanZhi()}\u5E74 ${lunar.getMonthInGanZhi()}\u6708 ${lunar.getDayInGanZhi()}\u65E5`,
      ko: `${lunar.getYearInGanZhi()}\uB144 ${lunar.getMonthInGanZhi()}\uC6D4 ${lunar.getDayInGanZhi()}\uC77C`,
      zh: `${lunar.getYearInGanZhi()}\u5E74 ${lunar.getMonthInGanZhi()}\u6708 ${lunar.getDayInGanZhi()}\u65E5`
    }),
    yi: lunar.getDayYi().slice(0, 12).map((w) => localizeAct(locale, w)),
    ji: lunar.getDayJi().slice(0, 10).map((w) => localizeAct(locale, w)),
    chongSha: pickL(locale, {
      en: `Clash ${lunar.getDayChongDesc()} \xB7 Sha ${shaLoc}`,
      ja: `\u885D\uFF1A${lunar.getDayChongDesc()} \u30FB \u715E\u65B9\uFF1A${shaLoc}`,
      ko: `\uCDA9(\u6C96) ${lunar.getDayChongDesc()} \xB7 \uC0B4\uBC29(\u715E) ${shaLoc}`,
      zh: `\u6C96${lunar.getDayChongDesc()} \xB7 \u715E${lunar.getDaySha()}`
    }),
    pengZu: `${lunar.getPengZuGan()} \xB7 ${lunar.getPengZuZhi()}`,
    xiDirection: localizeDir(locale, lunar.getDayPositionXiDesc()),
    caiDirection: localizeDir(locale, lunar.getDayPositionCaiDesc()),
    fuDirection: localizeDir(locale, lunar.getDayPositionFuDesc()),
    tianShen: `${lunar.getDayTianShen()}\uFF08${luckLoc}\uFF09`,
    auspiciousWindows
  };
}
function checkTaiSui(birthYear, locale = "zh-hant") {
  const z = ZODIAC_LIST[((birthYear - 4) % 12 + 12) % 12];
  const evalYear = (targetBranch) => {
    const b = z.branch;
    if (targetBranch === "\u5348") {
      if (b === "\u5348")
        return {
          status: pickL(locale, {
            en: "Zhi & Xing Tai Sui (Own Year)",
            ja: "\u5024\u592A\u6B73\u30FB\u5211\u592A\u6B73\uFF08\u672C\u547D\u5E74\uFF09",
            ko: "\uC9C1\uD0DC\uC138\xB7\uD615\uD0DC\uC138(\uBCF8\uBA85\uB144)",
            zh: "\u503C\u592A\u6B72\uFF0B\u5211\u592A\u6B72\uFF08\u672C\u547D\u5E74\uFF09"
          }),
          severity: "high",
          summary: pickL(locale, {
            en: "High-visibility reset year; avoid impulsive leaps and safeguard health.",
            ja: "2026\u5E74\u4E19\u5348\u306E\u672C\u547D\u5E74\u304B\u3064\u81EA\u5211\u306E\u5E74\u3067\u3059\u3002\u5909\u5316\u304C\u5927\u304D\u3044\u305F\u3081\u885D\u52D5\u7684\u306A\u6C7A\u65AD\u3092\u63A7\u3048\u3001\u4F53\u8ABF\u7BA1\u7406\u3068\u8DB3\u5834\u6574\u7406\u3092\u512A\u5148\u3057\u307E\u3057\u3087\u3046\u3002",
            ko: "2026\uB144 \uBCD1\uC624 \uBCF8\uBA85\uB144\uC774\uC790 \uC790\uD615\uC774 \uACB9\uCE58\uB294 \uD574\uC608\uC694. \uBCC0\uB3D9\uC774 \uD06C\uB2C8 \uCDA9\uB3D9\uC801\uC778 \uACB0\uC815\uC740 \uC904\uC774\uACE0 \uAC74\uAC15\uACFC \uC0DD\uD65C \uAD6C\uC870\uB97C \uC815\uBE44\uD558\uC138\uC694.",
            zh: "2026 \u4E19\u5348\u672C\u547D\u5E74\u517C\u5348\u5348\u81EA\u5211\uFF0C\u8B8A\u52D5\u5927\u3001\u5B9C\u4E3B\u52D5\u6574\u7406\u7D50\u69CB\u8207\u4FDD\u990A\u8EAB\u5FC3\u3002"
          })
        };
      if (b === "\u5B50")
        return {
          status: pickL(locale, {
            en: "Chong Tai Sui (Direct Clash)",
            ja: "\u885D\u592A\u6B73\uFF08\u6B63\u885D\u30FB\u8EE2\u6A5F\u306E\u5E74\uFF09",
            ko: "\uCDA9\uD0DC\uC138(\uC790\uC624\uCDA9\xB7\uD070 \uBCC0\uB3D9\uB144)",
            zh: "\u6C96\u592A\u6B72\uFF08\u6B63\u6C96\u6CE2\u52D5\u5E74\uFF09"
          }),
          severity: "high",
          summary: pickL(locale, {
            en: "Major career, move, or relational pivot\u2014embrace planned change.",
            ja: "\u5B50\u5348\u306E\u6B63\u885D\u306B\u3042\u305F\u308A\u3001\u8EE2\u8077\u30FB\u5F15\u3063\u8D8A\u3057\u30FB\u95A2\u4FC2\u6027\u306E\u5237\u65B0\u304C\u8D77\u304D\u3084\u3059\u3044\u5E74\u3067\u3059\u3002\u8A08\u753B\u7684\u306A\u5909\u5316\u3092\u81EA\u3089\u9078\u3076\u307B\u3069\u597D\u8EE2\u3057\u307E\u3059\u3002",
            ko: "\uC790\uC624 \uC815\uCDA9\uC73C\uB85C \uC774\uC9C1\xB7\uC774\uC0AC\xB7\uAD00\uACC4 \uC804\uD658\uC774 \uD06C\uAC8C \uB4E4\uC5B4\uC624\uB294 \uD574\uC608\uC694. \uD53C\uD558\uB824 \uD558\uAE30\uBCF4\uB2E4 \uACC4\uD68D\uB41C \uBCC0\uD654\uB97C \uC8FC\uB3C4\uD558\uBA74 \uC624\uD788\uB824 \uD638\uC7AC\uAC00 \uB3FC\uC694.",
            zh: "\u5B50\u5348\u6B63\u6C96\uFF0C\u4E3B\u52D5\u63DB\u8ECC\u3001\u642C\u9077\u6216\u5347\u7D1A\u5C08\u6848\u6700\u80FD\u5316\u6C96\u70BA\u52D5\u3002"
          })
        };
      if (b === "\u4E11")
        return {
          status: pickL(locale, {
            en: "Hai Tai Sui (Friction)",
            ja: "\u5BB3\u592A\u6B73\uFF08\u5BFE\u4EBA\u9762\u306E\u3059\u308C\u9055\u3044\u6CE8\u610F\uFF09",
            ko: "\uD574\uD0DC\uC138(\uC778\uAC04\uAD00\uACC4 \uB9C8\uCC30 \uC8FC\uC758)",
            zh: "\u5BB3\u592A\u6B72\uFF08\u9632\u4EBA\u969B\u6697\u8017\uFF09"
          }),
          severity: "medium",
          summary: pickL(locale, {
            en: "Watch subtle workplace friction and put agreements in writing.",
            ja: "\u5348\u4E11\u76F8\u5BB3\u306E\u305F\u3081\u3001\u8077\u5834\u3084\u5171\u540C\u6848\u4EF6\u3067\u306E\u3059\u308C\u9055\u3044\u306B\u6CE8\u610F\u304C\u5FC5\u8981\u3067\u3059\u3002\u7D04\u675F\u306F\u5FC5\u305A\u66F8\u9762\u3067\u6B8B\u3057\u307E\u3057\u3087\u3046\u3002",
            ko: "\uC624\uCD95 \uC0C1\uD574\uB85C \uC9C1\uC7A5\uC774\uB098 \uB3D9\uC5C5\uC5D0\uC11C \uC624\uD574\uAC00 \uC0DD\uAE30\uAE30 \uC26C\uC6CC\uC694. \uC911\uC694\uD55C \uC57D\uC18D\uACFC \uC870\uAC74\uC740 \uAF2D \uBB38\uC11C\uB85C \uB0A8\uACA8\uB450\uC138\uC694.",
            zh: "\u5348\u4E11\u76F8\u5BB3\uFF0C\u4EBA\u969B\u8207\u5408\u4F5C\u5408\u7D04\u52D9\u5FC5\u8B1B\u660E\u908A\u754C\u3001\u5C11\u652C\u4E8B\u4E0A\u8EAB\u3002"
          })
        };
      if (b === "\u536F")
        return {
          status: pickL(locale, {
            en: "Po Tai Sui (Minor Friction)",
            ja: "\u7834\u592A\u6B73\uFF08\u4E88\u5B9A\u5909\u66F4\u30FB\u7D30\u90E8\u306B\u6CE8\u610F\uFF09",
            ko: "\uD30C\uD0DC\uC138(\uC77C\uC815\xB7\uC9C0\uCD9C \uBCC0\uC218 \uC8FC\uC758)",
            zh: "\u7834\u592A\u6B72\uFF08\u9632\u7D30\u7BC0\u7834\u8017\uFF09"
          }),
          severity: "medium",
          summary: pickL(locale, {
            en: "Minor schedule/financial hiccups\u2014double-check details.",
            ja: "\u536F\u5348\u76F8\u7834\u306E\u5E74\u3067\u3059\u3002\u885D\u52D5\u8CB7\u3044\u3084\u7761\u7720\u4E0D\u8DB3\u3001\u6025\u306A\u4E88\u5B9A\u5909\u66F4\u306B\u6C17\u3092\u3064\u3051\u3066\u3086\u3068\u308A\u3042\u308B\u8A08\u753B\u3092\u5FC3\u304C\u3051\u3066\u304F\u3060\u3055\u3044\u3002",
            ko: "\uBB18\uC624 \uC0C1\uD30C\uC758 \uD574\uC608\uC694. \uAC10\uC815\uC801 \uC18C\uBE44\uB098 \uC218\uBA74 \uBD80\uC871, \uAC11\uC791\uC2A4\uB7EC\uC6B4 \uC77C\uC815 \uBCC0\uACBD\uC5D0 \uB300\uBE44\uD574 \uC5EC\uC720 \uC788\uAC8C \uC6C0\uC9C1\uC774\uC138\uC694.",
            zh: "\u536F\u5348\u76F8\u7834\uFF0C\u7559\u610F\u60C5\u7DD2\u6D88\u8CBB\u3001\u7761\u7720\u8207\u7A81\u767C\u8A08\u756B\u8B8A\u66F4\u3002"
          })
        };
      return {
        status: pickL(locale, {
          en: "Clear of Tai Sui",
          ja: "\u72AF\u592A\u6B73\u306A\u3057\uFF08\u7A4F\u3084\u304B\u306B\u524D\u9032\uFF09",
          ko: "\uD0DC\uC138 \uCDA9\uB3CC \uC5C6\uC74C(\uD3C9\uC628\uD55C \uC21C\uD56D)",
          zh: "\u7121\u72AF\u592A\u6B72\uFF08\u5E73\u7A69\u9806\u884C\uFF09"
        }),
        severity: "clear",
        summary: pickL(locale, {
          en: "No Tai Sui clash in 2026; focus steadily on core goals.",
          ja: "2026\u5E74\u306F\u592A\u6B73\u306E\u5927\u304D\u306A\u885D\u7A81\u304C\u306A\u304F\u3001\u672C\u696D\u3084\u76EE\u6A19\u306E\u7A4D\u307F\u4E0A\u3052\u306B\u96C6\u4E2D\u3057\u3084\u3059\u3044\u4E00\u5E74\u3067\u3059\u3002",
          ko: "2026\uB144\uC5D0\uB294 \uD0DC\uC138 \uCDA9\uB3CC\uC774 \uC5C6\uC5B4 \uBCF8\uC5C5\uACFC \uD575\uC2EC \uBAA9\uD45C\uB97C \uCC28\uBD84\uD788 \uBC00\uACE0 \uB098\uAC00\uAE30 \uC88B\uC740 \uD574\uC608\uC694.",
          zh: "2026 \u7121\u72AF\u592A\u6B72\u6C96\u58D3\uFF0C\u53EF\u5C08\u6CE8\u63A8\u9032\u4E3B\u696D\u8207\u500B\u4EBA\u76EE\u6A19\u3002"
        })
      };
    }
    if (b === "\u672A")
      return {
        status: pickL(locale, {
          en: "Zhi Tai Sui (Own Year 2027)",
          ja: "\u5024\u592A\u6B73\uFF082027\u5E74\u30FB\u672C\u547D\u5E74\uFF09",
          ko: "\uC9C1\uD0DC\uC138(2027 \uBCF8\uBA85\uB144)",
          zh: "\u503C\u592A\u6B72\uFF082027 \u672C\u547D\u5E74\uFF09"
        }),
        severity: "high",
        summary: pickL(locale, {
          en: "2027 Ding-Wei own-zodiac reset\u2014ideal for intentional renewal, avoid reckless bets.",
          ja: "2027\u5E74\u4E01\u672A\u306E\u672C\u547D\u5E74\u3067\u3059\u3002\u611F\u60C5\u3084\u5224\u65AD\u306E\u632F\u308C\u5E45\u304C\u5927\u304D\u3044\u305F\u3081\u3001\u4F4F\u66FF\u3048\u30FB\u30AD\u30E3\u30EA\u30A2\u5237\u65B0\u30FB\u6176\u4E8B\u306A\u3069\u8A08\u753B\u7684\u306A\u7BC0\u76EE\u3065\u304F\u308A\u304C\u958B\u904B\u306E\u9375\u306B\u306A\u308A\u307E\u3059\u3002",
          ko: "2027\uB144 \uC815\uBBF8 \uBCF8\uBA85\uB144\uC73C\uB85C \uAC10\uC815\uACFC \uC120\uD0DD\uC758 \uC9C4\uD3ED\uC774 \uCEE4\uC838\uC694. \uC774\uC0AC\xB7\uC804\uD658\xB7\uACBD\uC0AC\uCC98\uB7FC \uACC4\uD68D\uB41C \uC0C8 \uCD9C\uBC1C\uC744 \uC2A4\uC2A4\uB85C \uB9CC\uB4E4\uBA74 \uC561\uC6B4\uC744 \uB35C \uC218 \uC788\uC5B4\uC694.",
          zh: "2027 \u4E01\u672A\u672C\u547D\u5E74\uFF0C\u5168\u5E74\u60C5\u7DD2\u8207\u6C7A\u7B56\u5F35\u529B\u9AD8\uFF0C\u4E3B\u52D5\u505A\u91CD\u5927\u898F\u5283\uFF08\u8CB7\u623F\uFF0F\u8F49\u578B\uFF0F\u5A5A\u6176\uFF09\u53EF\u4E00\u559C\u64CB\u4E09\u707D\u3002"
        })
      };
    if (b === "\u4E11")
      return {
        status: pickL(locale, {
          en: "Chong Tai Sui (Direct Clash 2027)",
          ja: "\u885D\u592A\u6B73\uFF082027\u5E74\u30FB\u4E11\u672A\u6B63\u885D\uFF09",
          ko: "\uCDA9\uD0DC\uC138(2027 \uCD95\uBBF8\uCDA9\xB7\uC804\uD658\uAE30)",
          zh: "\u6C96\u592A\u6B72\uFF08\u4E11\u672A\u6B63\u6C96\uFF09"
        }),
        severity: "high",
        summary: pickL(locale, {
          en: "2027 opens your Earth vault\u2014huge career/relocation pivot year; keep cash reserves.",
          ja: "2027\u5E74\u306F\u4E11\u672A\u6B63\u885D\u306E\u300C\u958B\u5EAB\u300D\u306B\u3042\u305F\u308A\u3001\u8EE2\u8077\u30FB\u79FB\u4F4F\u30FB\u5927\u578B\u8CC7\u7523\u306E\u898B\u76F4\u3057\u306A\u3069\u5927\u304D\u306A\u8EE2\u6A5F\u304C\u8A2A\u308C\u307E\u3059\u3002\u624B\u5143\u8CC7\u91D1\u3092\u539A\u3081\u306B\u4FDD\u3061\u307E\u3057\u3087\u3046\u3002",
          ko: "2027\uB144 \uCD95\uBBF8 \uC815\uCDA9\uC740 \uC7AC\uACE0(\u5EAB)\uAC00 \uC5F4\uB9AC\uB294 \uAC15\uD55C \uBCC0\uB3D9\uAE30\uC608\uC694. \uC774\uC9C1\xB7\uC774\uB3D9\xB7\uBD80\uB3D9\uC0B0 \uACB0\uC815\uC774 \uCEE4\uC9C8 \uC218 \uC788\uC73C\uB2C8 \uD604\uAE08 \uC5EC\uB825\uC744 \uAF2D \uD655\uBCF4\uD558\uC138\uC694.",
          zh: "2027 \u4E11\u672A\u6B63\u6C96\u70BA\u5F37\u70C8\u52D5\u76EA\u8207\u958B\u5EAB\u5E74\uFF1A\u63DB\u5DE5\u4F5C\u3001\u8DE8\u57CE\u767C\u5C55\u6216\u5927\u5B97\u7F6E\u7522\u52D5\u8C61\u6975\u5F37\uFF0C\u5207\u5FCC\u76F2\u76EE\u501F\u8CB8\u3002"
        })
      };
    if (b === "\u5B50")
      return {
        status: pickL(locale, {
          en: "Hai Tai Sui (2027)",
          ja: "\u5BB3\u592A\u6B73\uFF082027\u5E74\u30FB\u5B50\u672A\u76F8\u5BB3\uFF09",
          ko: "\uD574\uD0DC\uC138(2027 \uC790\uBBF8\uC0C1\uD574)",
          zh: "\u5BB3\u592A\u6B72\uFF08\u5B50\u672A\u76F8\u5BB3\uFF09"
        }),
        severity: "medium",
        summary: pickL(locale, {
          en: "Guard against subtle partnership misunderstandings and silent cash leaks.",
          ja: "\u5B50\u672A\u76F8\u5BB3\u306B\u3088\u308A\u3001\u30D1\u30FC\u30C8\u30CA\u30FC\u3084\u5354\u696D\u5148\u3068\u306E\u8A8D\u8B58\u9055\u3044\u304C\u8D77\u304D\u3084\u3059\u3044\u5E74\u3067\u3059\u3002\u5951\u7D04\u6761\u4EF6\u3068\u5BB6\u8A08\u306E\u7D30\u90E8\u3092\u65E9\u3081\u306B\u70B9\u691C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
          ko: "\uC790\uBBF8 \uC0C1\uD574\uB85C \uAC00\uAE4C\uC6B4 \uC0AC\uC774\uB098 \uB3D9\uC5C5\uC5D0\uC11C \uC624\uD574\uC640 \uC791\uC740 \uAE08\uC804 \uB204\uC218\uAC00 \uC0DD\uAE30\uAE30 \uC26C\uC6CC\uC694. \uACC4\uC57D\uC11C\uC640 \uC815\uC0B0\uC744 \uAE54\uB054\uD558\uAC8C \uAD00\uB9AC\uD558\uC138\uC694.",
          zh: "\u5B50\u672A\u76F8\u5BB3\uFF0C\u89AA\u5BC6\u95DC\u4FC2\u8207\u5546\u696D\u5408\u5925\u5BB9\u6613\u51FA\u73FE\u8AA4\u89E3\u8207\u4FE1\u4EFB\u8003\u9A57\uFF0C\u5408\u7D04\u767D\u7D19\u9ED1\u5B57\u6700\u7A69\u3002"
        })
      };
    if (b === "\u620C")
      return {
        status: pickL(locale, {
          en: "Xing & Po Tai Sui (2027)",
          ja: "\u5211\u592A\u6B73\u30FB\u7834\u592A\u6B73\uFF082027\u5E74\u30FB\u672A\u620C\u76F8\u5211\uFF09",
          ko: "\uD615\uD0DC\uC138\xB7\uD30C\uD0DC\uC138(2027 \uBBF8\uC220\uC0C1\uD615)",
          zh: "\u5211\u592A\u6B72\uFF0B\u7834\u592A\u6B72\uFF08\u672A\u620C\u76F8\u5211\uFF09"
        }),
        severity: "medium",
        summary: pickL(locale, {
          en: "Watch legal/compliance details, stubbornness, and sudden expenses.",
          ja: "\u672A\u620C\u76F8\u5211\u30FB\u76F8\u7834\u306E\u5E74\u3067\u3059\u3002\u610F\u5730\u3092\u5F35\u3089\u305A\u4E00\u6B69\u8B72\u308B\u67D4\u8EDF\u3055\u3068\u3001\u66F8\u985E\u30FB\u6CD5\u52D9\u30FB\u7A81\u767A\u51FA\u8CBB\u306E\u30C1\u30A7\u30C3\u30AF\u304C\u96E3\u3092\u9060\u3056\u3051\u307E\u3059\u3002",
          ko: "\uBBF8\uC220 \uC0C1\uD615\xB7\uC0C1\uD30C\uC758 \uD574\uC608\uC694. \uACE0\uC9D1\uC744 \uBD80\uB9AC\uAC70\uB098 \uBB34\uB9AC\uD55C \uAE08\uC804 \uAC70\uB798\uB97C \uD53C\uD558\uACE0 \uBB38\uC11C\xB7\uC138\uBB34 \uB514\uD14C\uC77C\uC744 \uAF3C\uAF3C\uD788 \uCC59\uAE30\uC138\uC694.",
          zh: "\u672A\u620C\u76F8\u5211\u5E36\u7834\uFF0C\u9632\u56FA\u57F7\u786C\u625B\u3001\u4EBA\u60C5\u501F\u8CB8\u8207\u6587\u66F8\u758F\u6F0F\uFF0C\u9047\u4E8B\u9000\u4E00\u6B65\u53CD\u800C\u4F54\u512A\u3002"
        })
      };
    return {
      status: pickL(locale, {
        en: "Clear of Tai Sui in 2027",
        ja: "2027\u5E74\u30FB\u72AF\u592A\u6B73\u306A\u3057\uFF08\u8FFD\u3044\u98A8\u306E\u5E74\uFF09",
        ko: "2027\uB144 \uD0DC\uC138 \uCDA9\uB3CC \uC5C6\uC74C(\uC21C\uD48D)",
        zh: "2027 \u7121\u72AF\u592A\u6B72\uFF08\u9806\u98A8\u7121\u7919\uFF09"
      }),
      severity: "clear",
      summary: pickL(locale, {
        en: "Free of 2027 Tai Sui friction\u2014prime year to build and scale.",
        ja: "2027\u5E74\u4E01\u672A\u306F\u592A\u6B73\u306E\u9006\u98A8\u304C\u306A\u304F\u3001\u4E8B\u696D\u62E1\u5927\u3084\u8CC7\u7523\u5F62\u6210\u3092\u601D\u3044\u5207\u3063\u3066\u9032\u3081\u3089\u308C\u308B\u597D\u8ABF\u5E74\u3067\u3059\u3002",
        ko: "2027\uB144 \uC815\uBBF8\uB144\uC5D0\uB294 \uD0DC\uC138 \uBD80\uB2F4\uC774 \uC5C6\uC5B4 \uCEE4\uB9AC\uC5B4 \uD655\uC7A5\uACFC \uC790\uC0B0 \uCD95\uC801\uC744 \uC790\uC2E0 \uC788\uAC8C \uCD94\uC9C4\uD558\uAE30 \uC88B\uC544\uC694.",
        zh: "2027 \u4E01\u672A\u5E74\u7121\u72AF\u592A\u6B72\u58D3\u529B\uFF0C\u5229\u65BC\u653E\u624B\u63A8\u9032\u4E8B\u696D\u8207\u7D2F\u7A4D\u8CC7\u7522\u3002"
      })
    };
  };
  const y26 = evalYear("\u5348");
  const y27 = evalYear("\u672A");
  return {
    engineVersion: "solis-taisui-1.0.0 (2026 Bing-Wu & 2027 Ding-Wei)",
    birthYear,
    zodiacZh: z.zh,
    zodiacEn: z.en,
    zodiacLabel: pickL(locale, { en: z.en, ja: z.ja, ko: z.ko, zh: z.zh }),
    year2026: y26,
    year2027: y27,
    curiosityHook: pickL(locale, {
      en: `Zodiac-only Tai Sui only captures 25% of the picture \u2014 unlock how 2027 Ding-Wei hits your exact Day Master & which 2 months need extra protection (20 pts).`,
      ja: `\u5E72\u652F\uFF08\u5E74\u67F1\uFF09\u3060\u3051\u3067\u898B\u308B\u592A\u6B73\u30C1\u30A7\u30C3\u30AF\u306F\u547D\u5F0F\u5168\u4F53\u306E\u7D0425%\u306B\u904E\u304E\u307E\u305B\u3093\u30022027\u5E74\u4E01\u672A\u304C\u3042\u306A\u305F\u306E\u65E5\u67F1\uFF08\u914D\u5076\u8005\u5BAE\uFF09\u3084\u6708\u67F1\uFF08\u4ED5\u4E8B\u5BAE\uFF09\u306B\u3069\u3046\u4F5C\u7528\u3059\u308B\u304B\u3001\u6708\u5225\u306E\u8981\u6CE8\u610F\u6642\u671F\u307E\u3067\u8A73\u7D30\u9451\u5B9A\uFF0820\u30DD\u30A4\u30F3\u30C8\uFF09\u3067\u3054\u78BA\u8A8D\u3044\u305F\u3060\u3051\u307E\u3059\u3002`,
      ko: `\uB760(\uB144\uC9C0)\uB9CC\uC73C\uB85C \uBCF4\uB294 \uD0DC\uC138\xB7\uC0BC\uC7AC\uB294 \uC804\uCCB4 \uC0AC\uC8FC\uC758 25%\uC5D0 \uBD88\uACFC\uD574\uC694. 2027\uB144 \uC815\uBBF8\uB144\uC774 \uB0B4 \uC77C\uC8FC(\uBC30\uC6B0\uC790\uAD81)\uC640 \uC6D4\uC8FC(\uC9C1\uC5C5\uAD81)\uB97C \uC5B4\uB5BB\uAC8C \uAC74\uB4DC\uB9AC\uB294\uC9C0, \uAF2D \uC870\uC2EC\uD574\uC57C \uD560 \uB450 \uB2EC\uAE4C\uC9C0 \uC2EC\uCE35 \uD480\uC774(20\uD3EC\uC778\uD2B8)\uB85C \uD655\uC778\uD574 \uBCF4\uC138\uC694.`,
      zh: `\u751F\u8096\u72AF\u592A\u6B72\u53EA\u770B\u5E74\u652F\u4E00\u67F1\uFF01\u771F\u6B63\u6C7A\u5B9A 2027 \u5409\u51F6\u7684\u662F\u4E01\u672A\u6709\u6C92\u6709\u6C96\u5230\u4F60\u7684\u65E5\u67F1\u592B\u59BB\u5BAE\u6216\u6708\u67F1\u4E8B\u696D\u5BAE\u2014\u2014\u89E3\u9396\u500B\u4EBA\u5C08\u5C6C\u592A\u6B72\u6708\u5EA6\u8B77\u8EAB\u6307\u5357\uFF0820 \u9EDE\uFF09\uFF01`
    }),
    protectionSteps: [
      pickL(locale, {
        en: "Schedule a routine health checkup or dental cleaning in Feb\u2013Mar (traditional auspicious 'release').",
        ja: "\u7ACB\u6625\u524D\u5F8C\uFF082\u301C3\u6708\uFF09\u306B\u5065\u5EB7\u8A3A\u65AD\u3084\u6B6F\u79D1\u30AF\u30EA\u30FC\u30CB\u30F3\u30B0\u3092\u4E88\u5B9A\u3057\u3001\u7A4F\u3084\u304B\u306A\u5F62\u3067\u5384\u843D\u3068\u3057\u30FB\u5FC3\u8EAB\u306E\u5237\u65B0\u3092\u884C\u3044\u307E\u3057\u3087\u3046\u3002",
        ko: "\uC785\uCD98 \uC804\uD6C4(2~3\uC6D4)\uC5D0 \uAC74\uAC15\uAC80\uC9C4\uC774\uB098 \uC2A4\uCF00\uC77C\uB9C1, \uD5CC\uD608\xB7\uAE30\uBD80 \uB4F1\uC73C\uB85C \uAE30\uC6B4\uC744 \uBA3C\uC800 \uC21C\uD658\uC2DC\uD0A4\uBA74 \uC561\uB55C\uC5D0 \uB3C4\uC6C0\uC774 \uB3FC\uC694.",
        zh: "\u7ACB\u6625\u524D\u5F8C\uFF082 \u6708\uFF09\u5B89\u6392\u5E74\u5EA6\u5065\u6AA2\u3001\u6D17\u7259\u6216\u6350\u8840\u884C\u5584\uFF0C\u4EE5\u4E3B\u52D5\u66F4\u65B0\u61C9\u9A57\u6D41\u5E74\u52D5\u8C61\u3002"
      }),
      pickL(locale, {
        en: "Avoid co-signing loans or unverified high-leverage investments during clash months (Jul\u2013Aug 2027).",
        ja: "2027\u5E747\u6708\uFF08\u672A\u6708\uFF09\u306810\u6708\uFF08\u620C\u6708\uFF09\u306F\u624B\u5143\u8CC7\u91D1\u306E\u5B89\u5168\u3092\u6700\u512A\u5148\u306B\u3057\u3001\u4FDD\u8A3C\u4EBA\u306E\u5F15\u304D\u53D7\u3051\u3084\u9AD8\u30EC\u30D0\u30EC\u30C3\u30B8\u6295\u8CC7\u306F\u907F\u3051\u3066\u304F\u3060\u3055\u3044\u3002",
        ko: "2027\uB144 7\uC6D4(\uBBF8\uC6D4)\uACFC 10\uC6D4(\uC220\uC6D4)\uC5D0\uB294 \uD604\uAE08\uD750\uB984\uC744 \uBCF4\uC218\uC801\uC73C\uB85C \uC9C0\uD0A4\uACE0, \uBCF4\uC99D\uC774\uB098 \uBB34\uB9AC\uD55C \uD22C\uC790\xB7\uAE08\uC804 \uB300\uC5EC\uB294 \uD53C\uD558\uC138\uC694.",
        zh: "2027 \u5E74 7 \u6708\uFF08\u4E01\u672A\u4F0F\u541F\u6708\uFF09\u8207 10 \u6708\uFF08\u620C\u6708\uFF09\u56B4\u5B88\u73FE\u91D1\u6D41\uFF0C\u7D55\u4E0D\u66FF\u4EBA\u4F5C\u4FDD\u6216\u885D\u52D5\u501F\u8CB8\u3002"
      }),
      pickL(locale, {
        en: "Channel clash energy proactively into planned upgrades (moving, upskilling, launching a milestone).",
        ja: "\u5909\u52D5\u306E\u30A8\u30CD\u30EB\u30AE\u30FC\u3092\u300C\u5F15\u3063\u8D8A\u3057\u30FB\u8CC7\u683C\u53D6\u5F97\u30FB\u4E8B\u696D\u30EA\u30D6\u30E9\u30F3\u30C7\u30A3\u30F3\u30B0\u300D\u306A\u3069\u524D\u5411\u304D\u306A\u5237\u65B0\u306B\u5145\u3066\u308B\u3053\u3068\u3067\u3001\u8EE2\u6A5F\u3092\u98DB\u8E8D\u306E\u8DB3\u304C\u304B\u308A\u306B\u5909\u3048\u3089\u308C\u307E\u3059\u3002",
        ko: "\uBCC0\uB3D9\uC6B4\uC758 \uC5D0\uB108\uC9C0\uB97C \uC774\uC0AC\xB7\uC790\uACA9\uC99D \uCDE8\uB4DD\xB7\uCEE4\uB9AC\uC5B4 \uC804\uD658 \uAC19\uC740 \uACC4\uD68D\uB41C \uC5C5\uADF8\uB808\uC774\uB4DC\uC5D0 \uBA3C\uC800 \uC4F0\uBA74 \uC624\uD788\uB824 \uB3C4\uC57D\uC758 \uBC1C\uD310\uC774 \uB3FC\uC694.",
        zh: "\u628A\u72AF\u592A\u6B72\u7684\u300C\u52D5\u80FD\u300D\u4E3B\u52D5\u7528\u5728\u642C\u5BB6\u3001\u8003\u8B49\u3001\u7CFB\u7D71\u8F49\u578B\u6216\u6D77\u5916\u62D3\u5C55\u4E0A\uFF0C\u53CD\u80FD\u5316\u6C96\u70BA\u5927\u904B\u8DF3\u677F\u3002"
      })
    ]
  };
}

// ../../src/lib/engines/tarot.ts
var MAJOR_ARCANA_RAW = [
  ["The Fool", "Yes", ["New beginning", "Leap of faith", "Openness"], ["Recklessness", "Hesitation", "Unplanned risk"], "Fresh chapter inviting bold curiosity with clear eyes."],
  ["The Magician", "Yes", ["Resourcefulness", "Agency", "Execution"], ["Scattered focus", "Self-doubt", "Delay"], "You already hold the tools\u2014convert intention into concrete action."],
  ["The High Priestess", "Maybe", ["Intuition", "Hidden timing", "Patience"], ["Ignoring signals", "Surface noise", "Secrets"], "Wait until obscured facts surface before locking a final choice."],
  ["The Empress", "Yes", ["Abundance", "Nurturing", "Growth"], ["Creative block", "Over-giving", "Stagnation"], "Fertile timing for relationships, creative launches, and steady nourishment."],
  ["The Emperor", "Yes", ["Structure", "Authority", "Stability"], ["Rigidity", "Control friction", "Over-management"], "Discipline and clear boundaries create durable leverage now."],
  ["The Hierophant", "Maybe", ["Tradition", "Mentorship", "Commitment"], ["Outgrown rules", "Non-conformity", "Questioning"], "Lean on proven frameworks or a trusted advisor before improvising."],
  ["The Lovers", "Yes", ["Alignment", "Mutual choice", "Harmony"], ["Mixed signals", "Indecision", "Value mismatch"], "Choose what matches your long-term values rather than short-term comfort."],
  ["The Chariot", "Yes", ["Momentum", "Direction", "Breakthrough"], ["Spinning wheels", "Loss of focus", "Forcing pace"], "Decisive focus overcomes competing pulls and unlocks forward speed."],
  ["Strength", "Yes", ["Calm courage", "Resilience", "Self-mastery"], ["Burnout", "Impatience", "Self-criticism"], "Gentle consistency outperforms brute force in this situation."],
  ["The Hermit", "Maybe", ["Reflection", "Clarity", "Solitude"], ["Isolation", "Over-analyzing", "Withdrawal"], "Step back from outside opinions to hear your own judgment clearly."],
  ["Wheel of Fortune", "Yes", ["Turning point", "Cycle shift", "Opportunity"], ["Resistance to change", "Timing lag", "Repetition"], "External timing is rotating\u2014adapt early rather than clinging to old patterns."],
  ["Justice", "Maybe", ["Fairness", "Truth", "Accountability"], ["Bias", "Unbalanced terms", "Avoidance"], "Weigh objective evidence and make sure agreements are symmetrical."],
  ["The Hanged Man", "Maybe", ["Pause", "New perspective", "Letting go"], ["Stalling", "Martyrdom", "Frustration"], "A deliberate pause reveals an angle you cannot see while rushing."],
  ["Death", "No", ["Clean ending", "Transformation", "Renewal"], ["Clinging", "Slow closure", "Fear of release"], "Closing an exhausted chapter creates space for a stronger next cycle."],
  ["Temperance", "Yes", ["Balance", "Integration", "Steady pacing"], ["Extremes", "Impatience", "Misalignment"], "Blend patience with incremental adjustment; middle ground wins."],
  ["The Devil", "No", ["Attachment", "Temptation", "Shadow pattern"], ["Breaking free", "Reclaiming power", "Awareness"], "Notice where habit, fear, or codependency is narrowing your options."],
  ["The Tower", "No", ["Sudden truth", "Structural reset", "Awakening"], ["Delayed inevitability", "Holding fragile ground", "Rebuilding"], "What breaks now was already unstable\u2014rebuild on verifiable ground."],
  ["The Star", "Yes", ["Hope", "Renewal", "Quiet confidence"], ["Discouragement", "Low trust", "Fatigue"], "A calmer, restorative window opens after recent turbulence."],
  ["The Moon", "Maybe", ["Ambiguity", "Subconscious", "Caution"], ["Clarity emerging", "Dispelling illusion", "Hidden truth"], "Not every detail is visible yet; verify assumptions before committing."],
  ["The Sun", "Yes", ["Clarity", "Success", "Warmth"], ["Temporary delay", "Muted joy", "Over-exposure"], "Clear visibility, vitality, and positive momentum favor direct action."],
  ["Judgement", "Yes", ["Calling", "Evaluation", "Fresh start"], ["Self-doubt", "Unfinished business", "Hesitation"], "Review past lessons honestly and answer the next level of responsibility."],
  ["The World", "Yes", ["Completion", "Integration", "Milestone"], ["Loose ends", "Near-finish", "Delay"], "A major cycle is completing\u2014tie up final details before expanding."]
];
var SUITS = [
  { suit: "Wands", theme: "drive, initiative, and creative momentum", yesNoBias: "Yes" },
  { suit: "Cups", theme: "emotion, relationships, and intuition", yesNoBias: "Yes" },
  { suit: "Swords", theme: "clarity, communication, and hard decisions", yesNoBias: "Maybe" },
  { suit: "Pentacles", theme: "wealth, craft, and tangible results", yesNoBias: "Yes" }
];
var RANKS = [
  { name: "Ace", upright: "Pure spark & opening", reversed: "Delayed start", override: "Yes" },
  { name: "Two", upright: "Weighing two paths", reversed: "Stalemate", override: "Maybe" },
  { name: "Three", upright: "Expansion & collaboration", reversed: "Friction or misalignment", override: "Yes" },
  { name: "Four", upright: "Consolidation & stability", reversed: "Restlessness", override: "Maybe" },
  { name: "Five", upright: "Challenge & pressure test", reversed: "Recovery & release", override: "No" },
  { name: "Six", upright: "Progress & reciprocity", reversed: "Uneven exchange", override: "Yes" },
  { name: "Seven", upright: "Strategy & perseverance", reversed: "Second-guessing", override: "Maybe" },
  { name: "Eight", upright: "Fast movement & mastery", reversed: "Bottleneck", override: "Yes" },
  { name: "Nine", upright: "Near-completion & resilience", reversed: "Exhaustion", override: "Maybe" },
  { name: "Ten", upright: "Culmination & full load", reversed: "Letting go of excess", override: "Maybe" },
  { name: "Page", upright: "Fresh message & curiosity", reversed: "Mixed news", override: "Yes" },
  { name: "Knight", upright: "Active pursuit & movement", reversed: "Impulsive rush", override: "Yes" },
  { name: "Queen", upright: "Mature mastery & composure", reversed: "Over-extension", override: "Yes" },
  { name: "King", upright: "Strategic leadership & command", reversed: "Stubbornness", override: "Yes" }
];
function slugify(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function buildDeck() {
  const deck = MAJOR_ARCANA_RAW.map(([name, yesNo, upright, reversed, summary], idx) => ({
    id: idx,
    slug: slugify(name),
    name,
    arcana: "major",
    uprightKeywords: upright,
    reversedKeywords: reversed,
    yesNo,
    summary
  }));
  let id = deck.length;
  for (const s of SUITS) {
    for (const r of RANKS) {
      const name = `${r.name} of ${s.suit}`;
      deck.push({
        id: id++,
        slug: slugify(name),
        name,
        arcana: "minor",
        suit: s.suit,
        uprightKeywords: [r.upright, s.suit, "Forward signal"],
        reversedKeywords: [r.reversed, "Internal block", "Recalibrate"],
        yesNo: r.override ?? s.yesNoBias,
        summary: `${name} highlights ${s.theme} \u2014 centered on ${r.upright.toLowerCase()}.`
      });
    }
  }
  return deck;
}
var TAROT_DECK = buildDeck();
var TAROT_SPREADS = {
  yes_no: { label: "Yes / No Clarity (1 Card)", positions: ["Direct Signal"] },
  three_card: { label: "Past \xB7 Present \xB7 Next (3 Cards)", positions: ["Root / Past", "Current Energy", "Next 90 Days"] },
  love_five: {
    label: "Love & Mutual Feelings (5 Cards)",
    positions: ["Your Energy", "Their True Feelings", "Shared Connection", "Core Blocker", "Likely Trajectory"]
  },
  reunion_three: {
    label: "Reunion / Unfinished Chapter (3 Cards)",
    positions: ["What Still Lingers", "Their Current Stance", "Best Next Move"]
  }
};
function drawTarotSpread(spread, question, allowReversed = true) {
  const spec = TAROT_SPREADS[spread];
  const pool = [...TAROT_DECK];
  const cards = [];
  for (const position of spec.positions) {
    const idx = Math.floor(Math.random() * pool.length);
    const [card] = pool.splice(idx, 1);
    const reversed = allowReversed ? Math.random() < 0.35 : false;
    cards.push({
      position,
      card,
      reversed,
      activeKeywords: reversed ? card.reversedKeywords : card.uprightKeywords
    });
  }
  let yesNoVerdict;
  if (spread === "yes_no") {
    const first = cards[0];
    yesNoVerdict = first.reversed && first.card.yesNo === "Yes" ? "Maybe" : first.card.yesNo;
  }
  return {
    spread,
    question: question.trim() || "What should I focus on right now?",
    drawnAt: (/* @__PURE__ */ new Date()).toISOString(),
    cards,
    yesNoVerdict
  };
}

// src/index.ts
var PKG_NAME = "solischart-mcp";
var PKG_VERSION = "1.0.0";
if (process.argv.includes("--version") || process.argv.includes("-v")) {
  process.stdout.write(`${PKG_NAME} v${PKG_VERSION}
`);
  process.exit(0);
}
if (process.argv.includes("--help") || process.argv.includes("-h")) {
  process.stdout.write(
    [
      `${PKG_NAME} v${PKG_VERSION} \u2014 Local deterministic MCP server by SolisChart (https://solischart.com)`,
      "",
      "Usage:",
      "  npx -y solischart-mcp          Start MCP JSON-RPC 2.0 stdio server",
      "  npx -y solischart-mcp --version",
      "",
      "Includes 13 local zero-API-key tools: True Solar Time, BaZi, Zi Wei Dou Shu,",
      "Western Natal Chart, Human Design, Vedic Jyotish, Sukuyo 27 Mansions,",
      "Dual-System Compatibility, Birth-Time Calibration, BZTI 32-Type, Huangli Almanac,",
      "2026/2027 Tai Sui Checker, and 78-Card Tarot."
    ].join("\n") + "\n"
  );
  process.exit(0);
}
var LOCALE_ENUM = ["en", "ja", "ko", "zh-hant", "zh-hans"];
function normalizeLocale(raw) {
  const s = String(raw || "en").toLowerCase();
  if (s === "ja" || s === "ko" || s === "zh-hant" || s === "zh-hans" || s === "en") {
    return s;
  }
  return "en";
}
var COMMON_BIRTH_PROPS = {
  year: { type: "integer", description: "Gregorian birth year (e.g. 1995)" },
  month: { type: "integer", minimum: 1, maximum: 12, description: "Gregorian birth month (1-12)" },
  day: { type: "integer", minimum: 1, maximum: 31, description: "Gregorian birth day (1-31)" },
  hour: { type: "integer", minimum: 0, maximum: 23, description: "Local civil hour (0-23)" },
  minute: { type: "integer", minimum: 0, maximum: 59, description: "Local civil minute (0-59)" },
  gender: { type: "string", enum: ["male", "female"], default: "female" },
  longitude: { type: "number", default: 121.56, description: "Birthplace longitude (+East, -West)" },
  latitude: { type: "number", default: 25.03, description: "Birthplace latitude (+North, -South)" },
  utcOffsetHours: { type: "number", default: 8, description: "Timezone UTC offset in hours (e.g. +8 Taipei, +9 Tokyo, -5 New York)" },
  cityName: { type: "string", default: "Custom Location" }
};
var TOOLS = [
  {
    name: "calculate_true_solar_time",
    description: "Compute astronomical True Solar Time (\u771F\u592A\u9633\u65F6) from civil clock time using longitude compensation and Meeus Equation of Time. Web tool: https://solischart.com/bazi-chart",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day", "hour", "minute", "longitude", "utcOffsetHours"],
      properties: {
        year: { type: "integer" },
        month: { type: "integer", minimum: 1, maximum: 12 },
        day: { type: "integer", minimum: 1, maximum: 31 },
        hour: { type: "integer", minimum: 0, maximum: 23 },
        minute: { type: "integer", minimum: 0, maximum: 59 },
        longitude: { type: "number", description: "Birthplace longitude (+East, -West)" },
        utcOffsetHours: { type: "number", description: "Standard UTC offset in hours" }
      }
    }
  },
  {
    name: "calculate_bazi",
    description: "Calculate deterministic Four Pillars BaZi chart (Day Master, Ten Gods, Hidden Stems, Shen Sha, Interactions, Da Yun Luck Pillars) with Meeus True Solar Time receipt. Visual tool: https://solischart.com/bazi-chart",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day", "hour", "minute", "gender", "longitude", "utcOffsetHours"],
      properties: COMMON_BIRTH_PROPS
    }
  },
  {
    name: "calculate_ziwei",
    description: "Calculate 12-Palace Zi Wei Dou Shu (Purple Star Astrology) chart with 14 Major Stars, brightness, and Four Transformations (Si Hua). Visual tool: https://solischart.com/ziwei-chart",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day", "hour", "minute", "gender", "longitude", "utcOffsetHours"],
      properties: {
        ...COMMON_BIRTH_PROPS,
        locale: { type: "string", enum: LOCALE_ENUM, default: "en" }
      }
    }
  },
  {
    name: "calculate_natal_chart",
    description: "Calculate Tropical Western Astrology natal chart (10 Planets, Ascendant, Midheaven, Lunar Nodes, Chiron, Houses, and Ptolemaic Aspects). Visual tool: https://solischart.com/birth-chart",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day", "hour", "minute", "latitude", "longitude", "utcOffsetHours"],
      properties: COMMON_BIRTH_PROPS
    }
  },
  {
    name: "calculate_human_design",
    description: "Calculate Human Design BodyGraph (Energy Type, Strategy, Inner Authority, Profile, 9 Centers, Defined Channels, and 64 Gates). Visual tool: https://solischart.com/human-design",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day", "hour", "minute", "latitude", "longitude", "utcOffsetHours"],
      properties: {
        ...COMMON_BIRTH_PROPS,
        locale: { type: "string", enum: LOCALE_ENUM, default: "en" }
      }
    }
  },
  {
    name: "calculate_vedic",
    description: "Calculate Vedic Astrology (Jyotish) chart using Lahiri Ayanamsa Sidereal zodiac, Lagna, Moon Nakshatra, and Vimshottari Dasha timeline. Visual tool: https://solischart.com/vedic",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day", "hour", "minute", "latitude", "longitude", "utcOffsetHours"],
      properties: {
        ...COMMON_BIRTH_PROPS,
        currentYear: { type: "integer", default: 2027 },
        locale: { type: "string", enum: LOCALE_ENUM, default: "en" }
      }
    }
  },
  {
    name: "calculate_sukuyo",
    description: "Calculate Japanese Sukuyo 27 Lunar Mansions (\u672C\u547D\u5BBF) and elemental profile from lunar birth date. Visual tool: https://solischart.com/sukuyo",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day"],
      properties: {
        year: { type: "integer" },
        month: { type: "integer", minimum: 1, maximum: 12 },
        day: { type: "integer", minimum: 1, maximum: 31 },
        locale: { type: "string", enum: LOCALE_ENUM, default: "en" }
      }
    }
  },
  {
    name: "calculate_compatibility",
    description: "Run Dual-System BaZi \xD7 Western Synastry compatibility between two birth records across 5 relationship lenses. Visual tool: https://solischart.com/compatibility",
    inputSchema: {
      type: "object",
      required: ["personA", "personB"],
      properties: {
        lens: { type: "string", enum: ["couple", "crush", "reunion", "business", "friend"], default: "couple" },
        personA: { type: "object", properties: COMMON_BIRTH_PROPS },
        personB: { type: "object", properties: COMMON_BIRTH_PROPS }
      }
    }
  },
  {
    name: "calibrate_birth_time",
    description: "Score all 12 Chinese two-hour Shichen birth windows against past major life-event years (breakthrough, pressure, relationship) for birth-time rectification. Visual tool: https://solischart.com/calibration",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day", "gender", "events"],
      properties: {
        year: { type: "integer" },
        month: { type: "integer", minimum: 1, maximum: 12 },
        day: { type: "integer", minimum: 1, maximum: 31 },
        gender: { type: "string", enum: ["male", "female"] },
        longitude: { type: "number", default: 121.56 },
        latitude: { type: "number", default: 25.03 },
        utcOffsetHours: { type: "number", default: 8 },
        events: {
          type: "array",
          items: {
            type: "object",
            required: ["year", "type"],
            properties: {
              year: { type: "integer" },
              type: { type: "string", enum: ["breakthrough", "pressure", "relationship"] }
            }
          }
        },
        locale: { type: "string", enum: LOCALE_ENUM, default: "en" }
      }
    }
  },
  {
    name: "calculate_bzti",
    description: "Compute 5-axis 32-Type BaZi personality archetype code (BZTI) with optional unknown-hour confidence scoring. Visual tool: https://solischart.com/bzti",
    inputSchema: {
      type: "object",
      required: ["year", "month", "day", "gender"],
      properties: {
        ...COMMON_BIRTH_PROPS,
        unknownHour: { type: "boolean", default: false },
        locale: { type: "string", enum: LOCALE_ENUM, default: "en" }
      }
    }
  },
  {
    name: "check_huangli_almanac",
    description: "Query Chinese Imperial Almanac (\u8001\u9EC4\u5386) for any date: Lunar date, Gan-Zhi, daily Do's & Don'ts (Yi/Ji), clashes, auspicious directions, plus 30-day auspicious window scan. Visual tool: https://solischart.com/huangli",
    inputSchema: {
      type: "object",
      required: ["date"],
      properties: {
        date: { type: "string", description: "YYYY-MM-DD (e.g. 2027-02-14)" },
        purpose: { type: "string", enum: ["opening", "wedding", "moving", "signing"], default: "opening" },
        locale: { type: "string", enum: LOCALE_ENUM, default: "en" }
      }
    }
  },
  {
    name: "check_tai_sui",
    description: "Check 2026 Bing-Wu (Fire Horse) and 2027 Ding-Wei (Fire Goat) Tai Sui clash status and practical protection steps for any birth year. Visual tool: https://solischart.com/tai-sui",
    inputSchema: {
      type: "object",
      required: ["birthYear"],
      properties: {
        birthYear: { type: "integer", description: "Gregorian birth year (e.g. 1995)" },
        locale: { type: "string", enum: LOCALE_ENUM, default: "en" }
      }
    }
  },
  {
    name: "draw_tarot",
    description: "Draw unique cards from the complete 78-card Rider-Waite tarot deck with upright/reversed orientation. Visual tool: https://solischart.com/tarot",
    inputSchema: {
      type: "object",
      properties: {
        spread: { type: "string", enum: ["yes_no", "three_card", "love_five", "reunion_three"], default: "three_card" },
        question: { type: "string", default: "" }
      }
    }
  }
];
function toBirthInput(raw) {
  return {
    year: Number(raw.year || 1995),
    month: Number(raw.month || 6),
    day: Number(raw.day || 15),
    hour: Number(raw.hour ?? 12),
    minute: Number(raw.minute ?? 0),
    gender: raw.gender === "male" ? "male" : "female",
    cityName: String(raw.cityName || "Custom Location"),
    latitude: Number(raw.latitude ?? 25.03),
    longitude: Number(raw.longitude ?? 121.56),
    utcOffsetHours: Number(raw.utcOffsetHours ?? 8),
    timezone: "UTC",
    applyTrueSolarTime: true,
    ziBoundary: "23:00"
  };
}
function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}
function handleRequest(req) {
  if (req.method?.startsWith("notifications/")) {
    return;
  }
  if (req.method === "ping") {
    return send({ jsonrpc: "2.0", id: req.id, result: {} });
  }
  if (req.method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id: req.id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: { name: PKG_NAME, version: PKG_VERSION },
        capabilities: { tools: {} }
      }
    });
  }
  if (req.method === "tools/list") {
    return send({ jsonrpc: "2.0", id: req.id, result: { tools: TOOLS } });
  }
  if (req.method === "tools/call") {
    const name = String(req.params?.name || "");
    const args = req.params?.arguments || {};
    const locale = normalizeLocale(args.locale);
    let data;
    let webUrl = "https://solischart.com";
    try {
      if (name === "calculate_true_solar_time") {
        webUrl = "https://solischart.com/bazi-chart";
        data = calculateTrueSolarTime({
          year: Number(args.year),
          month: Number(args.month),
          day: Number(args.day),
          hour: Number(args.hour),
          minute: Number(args.minute),
          longitude: Number(args.longitude),
          utcOffsetHours: Number(args.utcOffsetHours)
        });
      } else if (name === "calculate_bazi") {
        webUrl = "https://solischart.com/bazi-chart";
        data = calculateBaZiChart(toBirthInput(args));
      } else if (name === "calculate_ziwei") {
        webUrl = "https://solischart.com/ziwei-chart";
        data = calculateZiWeiChart(toBirthInput(args), locale);
      } else if (name === "calculate_natal_chart") {
        webUrl = "https://solischart.com/birth-chart";
        data = calculateWesternChart(toBirthInput(args));
      } else if (name === "calculate_human_design") {
        webUrl = "https://solischart.com/human-design";
        data = calculateHumanDesignChart(toBirthInput(args), locale);
      } else if (name === "calculate_vedic") {
        webUrl = "https://solischart.com/vedic";
        data = calculateVedicChart(toBirthInput(args), locale, Number(args.currentYear || 2027));
      } else if (name === "calculate_sukuyo") {
        webUrl = "https://solischart.com/sukuyo";
        data = calculateSukuyoChart(toBirthInput(args), locale);
      } else if (name === "calculate_compatibility") {
        webUrl = "https://solischart.com/compatibility";
        data = calculateCompatibility(
          toBirthInput(args.personA || {}),
          toBirthInput(args.personB || {}),
          args.lens || "couple"
        );
      } else if (name === "calibrate_birth_time") {
        webUrl = "https://solischart.com/calibration";
        const base = toBirthInput(args);
        const events = Array.isArray(args.events) ? args.events : [];
        data = calibrateBirthTime(
          {
            year: base.year,
            month: base.month,
            day: base.day,
            gender: base.gender,
            cityName: base.cityName,
            latitude: base.latitude,
            longitude: base.longitude,
            utcOffsetHours: base.utcOffsetHours,
            timezone: base.timezone,
            applyTrueSolarTime: base.applyTrueSolarTime,
            ziBoundary: base.ziBoundary
          },
          events,
          locale
        );
      } else if (name === "calculate_bzti") {
        webUrl = "https://solischart.com/bzti";
        data = calculateBztiProfile(toBirthInput(args), locale, Boolean(args.unknownHour));
      } else if (name === "check_huangli_almanac") {
        webUrl = "https://solischart.com/huangli";
        const purpose = args.purpose || "opening";
        data = getHuangliDay(String(args.date || "2027-02-14"), purpose, locale);
      } else if (name === "check_tai_sui") {
        webUrl = "https://solischart.com/tai-sui";
        data = checkTaiSui(Number(args.birthYear || 1995), locale);
      } else if (name === "draw_tarot") {
        webUrl = "https://solischart.com/tarot";
        data = drawTarotSpread(
          args.spread || "three_card",
          String(args.question || "")
        );
      } else {
        return send({
          jsonrpc: "2.0",
          id: req.id,
          error: { code: -32601, message: `Unknown tool: ${name}` }
        });
      }
      return send({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify({ source: webUrl, engine: `${PKG_NAME}@${PKG_VERSION}`, data }, null, 2)
            }
          ]
        }
      });
    } catch (err) {
      return send({
        jsonrpc: "2.0",
        id: req.id,
        result: {
          isError: true,
          content: [{ type: "text", text: `Tool error (${name}): ${err instanceof Error ? err.message : String(err)}` }]
        }
      });
    }
  }
}
var rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  if (!line.trim()) return;
  try {
    handleRequest(JSON.parse(line));
  } catch (err) {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(err) } });
  }
});
