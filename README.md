# solischart-mcp

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/solischart/solischart-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/solischart/solischart-mcp/actions/workflows/ci.yml)
[![MCP 2024-11-05](https://img.shields.io/badge/MCP-2024--11--05-black.svg)](https://modelcontextprotocol.io)
[![Glama MCP Server](https://glama.ai/mcp/servers/solischart/solischart-mcp/badges/score.svg)](https://glama.ai/mcp/servers/solischart/solischart-mcp)

> **Verifiable Benchmarks & Public Sample:** [16 Boundary Benchmarks & Methodology](https://solischart.com/editorial-methodology#benchmarks) · [Full Public Sample Report](https://solischart.com/sample-report) · [Developer Docs](https://solischart.com/developers/bazi-mcp)

**Zero-API-key, local deterministic Model Context Protocol (MCP) server** powered by [SolisChart](https://solischart.com).

Give **Claude Desktop, Claude Code, Cursor, Windsurf, Cline, and local AI agents** 13 verifiable astronomical & calendrical calculation tools so LLMs never hallucinate solar terms, True Solar Time, Four Pillars, Zi Wei palaces, planetary longitudes, Human Design gates, or Lunar Almanac dates.

- **100% Local & Private** — runs over stdio on your machine; birth data never leaves your device.
- **Zero API Keys Required** — runs directly via `npx -y github:solischart/solischart-mcp`.
- **Calculate First, Interpret Second** — deterministic JSON facts from `shunshi-bazi-core`, `iztro`, `astronomy-engine`, and `lunar-typescript`.
- **5-Locale Native Support** — `en`, `ja`, `ko`, `zh-hant`, and `zh-hans`.

---

## Quick Start

### Claude Desktop / Cursor / Windsurf (`mcpServers`)

```json
{
  "mcpServers": {
    "solischart": {
      "command": "npx",
      "args": ["-y", "github:solischart/solischart-mcp"]
    }
  }
}
```

### Claude Code CLI

```bash
claude mcp add solischart -- npx -y github:solischart/solischart-mcp
```

---

## Included Deterministic Local Tools (13)

| # | Tool Name | What It Computes | Interactive Web Calculator |
|---|---|---|---|
| 1 | `calculate_true_solar_time` | Longitude compensation + Meeus Equation of Time receipt | [BaZi Calculator](https://solischart.com/bazi-chart) |
| 2 | `calculate_bazi` | Four Pillars, Day Master, Ten Gods, Hidden Stems, Shen Sha, Interactions & Da Yun Luck Pillars | [BaZi Chart](https://solischart.com/bazi-chart) |
| 3 | `calculate_ziwei` | 12-Palace Zi Wei Dou Shu, 14 Major Stars & Four Transformations (Si Hua) | [Zi Wei Chart](https://solischart.com/ziwei-chart) |
| 4 | `calculate_natal_chart` | Tropical Western Natal Chart: 10 Planets, Ascendant, MC, Nodes, Chiron, Houses & Aspects | [Western Birth Chart](https://solischart.com/birth-chart) |
| 5 | `calculate_human_design` | Human Design BodyGraph: Type, Strategy, Authority, Profile, 9 Centers & 64 Gates | [Human Design](https://solischart.com/human-design) |
| 6 | `calculate_vedic` | Vedic Jyotish (Lahiri Sidereal): Lagna, Moon Nakshatra & Vimshottari Dasha | [Vedic Chart](https://solischart.com/vedic) |
| 7 | `calculate_sukuyo` | Japanese Sukuyo 27 Lunar Mansions (本命宿) | [Sukuyo 27 Mansions](https://solischart.com/sukuyo) |
| 8 | `calculate_compatibility` | Dual-System BaZi × Western Synastry Compatibility across 5 relationship lenses | [Compatibility Engine](https://solischart.com/compatibility) |
| 9 | `calibrate_birth_time` | 12-Shichen birth-time rectification scorer from past life-event years | [Birth-Time Calibrator](https://solischart.com/calibration) |
| 10 | `calculate_bzti` | 5-Axis 32-Type BaZi Personality Archetype with unknown-hour confidence scoring | [BZTI 32-Type](https://solischart.com/bzti) |
| 11 | `check_huangli_almanac` | Daily Chinese Almanac (Yi/Ji, Clashes, Directions) + 30-day Auspicious Date scan | [Chinese Almanac](https://solischart.com/huangli) |
| 12 | `check_tai_sui` | 2026 Bing-Wu (Horse) & 2027 Ding-Wei (Goat) Tai Sui clash status | [Tai Sui Checker](https://solischart.com/tai-sui) |
| 13 | `draw_tarot` | Complete 78-Card Rider–Waite Tarot spreads (upright & reversed) | [Free Tarot](https://solischart.com/tarot) |

---

## Example Prompts for Claude / Cursor

- *"Calculate my True Solar Time and BaZi Four Pillars for 1995-06-15 14:30 in Taipei (121.56°E, UTC+8), female."*
- *"Compare BaZi and Western synastry compatibility between Person A (1995-06-15 14:30, female) and Person B (1993-11-08 09:15, male) for marriage."*
- *"I don't know my exact birth hour. Score all 12 Shichen windows for 1995-06-15 (female) given breakthrough in 2021 and pressure in 2024."*
- *"Find the best wedding dates in the next 30 days starting from 2027-02-14 using the Chinese Almanac."*

---

## License

MIT © [SolisChart](https://solischart.com)
