# Bundled fonts

Self-hosted so the app works without internet access (the backend image
runs with `HF_HUB_OFFLINE=1`; the UI should not depend on a CDN either).
All three families are licensed under the SIL Open Font License 1.1.

| File | Family | Source |
|---|---|---|
| `Exo-2-latin.woff2` | Exo 2 (variable, 300–500, Latin subset) | Google Fonts |
| `JetBrains-Mono-latin.woff2` | JetBrains Mono (variable, 300–400, Latin subset) | Palnarium Tools design system |
| `PretendardVariable.woff2` | Pretendard Variable 1.3.9 (Hangul + Latin) | npm `pretendard` |

The families are those of the Palnarium Tools design system. Exo 2 has no
Hangul, so every stack falls back to Pretendard for Korean text.
