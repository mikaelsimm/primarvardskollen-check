# primarvardskollen-check

Stockholms vårdvalssida kontrolleras som pilot i en riktig Chromium-webbläsare
via Playwright. Den sparade jämförelsen omfattar sidtext, länkar och SHA-256 för
PDF-bilagor i vårdvalets avtalskatalog. Första lyckade körningen skapar en
separat baslinje (`state/<url-hash>.rendered.txt`); därefter visas ändringar i
`changes.json`. Om sidan eller någon bilaga inte kan läsas markeras källan
`OTILLGÄNGLIG` och baslinjen lämnas orörd. Det krävs ingen inloggning.

Lokalt: `npm ci`, `npx playwright install chromium` och `python check.py`.
GitHub Actions installerar Chromium vid varje körning. TakeCare/Tellus omfattas
inte av webbläsarpiloten eftersom den kräver behörig intern åtkomst.
