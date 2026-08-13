NOTICE — Attributions and Third-Party Components

This file records attributions, licenses and notes for third-party software, fonts, icons and services used by this project.

1) Open-Meteo (APIs)
   - Component: Open-Meteo Geocoding and Forecast APIs
   - URL: https://open-meteo.com/
   - Notes: Public weather APIs used for data. Review Open-Meteo terms of use for attribution or usage limits. The app includes a footer "dados via Open-Meteo".

2) Fonts (Google Fonts)
   - Fraunces, Inter, JetBrains Mono — served via Google Fonts CDN in `index.html`.
   - Licenses: Typically SIL Open Font License (OFL) or Apache 2.0 depending on the font. Verify each font's license upstream (Fraunces: SIL OFL, Inter: SIL OFL, JetBrains Mono: Apache-2.0).
   - Recommendation: For clear-cut compliance in production, host font files locally and keep a record of the upstream license files.

3) Weather icons (weather-icons CDN)
   - Resource: weather-icons CSS served via CDN
   - License: check upstream repository (commonly MIT or SIL OFL variants). Verify and include exact license text if used in redistribution.

4) Dev dependency: Jest
   - Package: jest
   - License: MIT
   - Usage: test runner (development only). MIT is permissive and compatible with ISC project license.

5) Project license
   - This repository currently includes an `LICENSE` file (ISC). `package.json` lists "license": "ISC".
   - ISC is a permissive license similar to MIT; it is compatible with commercial use and redistribution, but ensure third-party components with restrictive terms are respected.

Compliance notes and actions to take
- Verify exact license files for any bundled fonts or icon packs and include them (or their references) in this repository (e.g., `assets/fonts/LICENSE-*.txt`).
- If you plan to redistribute a bundled copy of fonts or icon sets, confirm the redistribution terms (OFL allows embedding but has requirements).
- Maintain `NOTICE.md` as the single source of attributions; update when adding third-party components.

If you want, I can:
- Fetch and embed exact license text files for the fonts and weather-icons (by adding them under `assets/licenses/`).
- Update `package.json` license field to match `LICENSE` if you choose a different license.
