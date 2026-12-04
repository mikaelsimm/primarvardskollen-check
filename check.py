import hashlib, json, difflib, datetime, pathlib, requests, subprocess
from bs4 import BeautifulSoup

SOURCES = [l.strip() for l in open("sources.txt") if l.strip() and not l.startswith("#")]
STATE = pathlib.Path("state"); STATE.mkdir(exist_ok=True)
changes, status = [], []

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "sv-SE,sv;q=0.9,en;q=0.8",
}

# Pilot: this page serves a JavaScript placeholder to plain HTTP clients.
RENDERED = {"https://vardgivarguiden.se/avtal/avtalsomrade/lov-vardval-stockholm/vardcentral/"}
SKANE_BROWSER = {
    "https://vardgivare.skane.se/uppdrag-avtal/lov/informationsmote-och-dialogmote/",
    "https://vardgivare.skane.se/kompetens-utveckling/nyheter/?archive=true",
    "https://www.skane.se/politik-och-demokrati/politik/politiska-organ/primarvardsnamnden/",
    "https://vardgivare.skane.se/kompetens-utveckling/sakkunniggrupper/ako-skane/",
    "https://vardgivare.skane.se/vardriktlinjer/lakemedel/skanelistan-med-bakgrundsmaterial/",
    "https://driftinfo.skane.se/",
}

for url in SOURCES:
    f = STATE / (hashlib.sha1(url.encode()).hexdigest() + ".txt")
    try:
        if url in RENDERED:
            # Keep the older HTTP baseline separate: it may contain only the JS warning.
            f = f.with_name(f.stem + ".rendered.txt")
            run = subprocess.run(["node", "render_stockholm.mjs", url],
                                 capture_output=True, text=True, timeout=120)
            if run.returncode:
                raise RuntimeError(run.stderr.strip()[:400] or "Webbläsarkontrollen misslyckades")
            text = run.stdout.strip()
            partial = "BILAGOR EJ VERIFIERADE" in text
            if not text.startswith("Vårdcentral\n"):
                raise RuntimeError("Avtalssidan saknar väntat innehåll")
        elif url in SKANE_BROWSER:
            f = f.with_name(f.stem + ".rendered.txt")
            run = subprocess.run(["node", "render_sources.mjs", url],
                                 capture_output=True, text=True, timeout=70)
            if run.returncode:
                raise RuntimeError(run.stderr.strip()[:400] or "Webbläsarkontrollen misslyckades")
            text = run.stdout.strip()
            if not text.startswith("SIDA\n") or len(text) < 250:
                raise RuntimeError("Källan saknar väntat sidinnehåll")
        else:
            r = requests.get(url, timeout=30, headers=HEADERS)
            r.raise_for_status()
            if url.lower().endswith(".pdf"):
                text = hashlib.sha1(r.content).hexdigest()
            else:
                soup = BeautifulSoup(r.text, "html.parser")
                for t in soup(["script", "style", "nav", "header", "footer", "noscript"]):
                    t.decompose()
                main = soup.find("main") or soup
                text = "\n".join(l.strip() for l in main.get_text("\n").splitlines() if l.strip())
    except Exception as e:
        status.append(f"OTILLGÄNGLIG | {url} | {e}")
        continue
    old = f.read_text() if f.exists() else None
    if old is None:
        status.append(f"BASLINJE | {url}")
    elif old != text:
        added = [l[2:] for l in difflib.ndiff(old.splitlines(), text.splitlines()) if l.startswith("+ ")]
        changes.append({"url": url, "tillagt": added[:40]})
        status.append(f"ÄNDRAD | {url}")
    else:
        status.append(f"OFÖRÄNDRAD | {url}")
    if url in RENDERED and partial:
        status.append(f"DELVIS KONTROLLERAD | {url} | Sidtext och länkar lästa; PDF-innehåll kunde inte verifieras")
    f.write_text(text)

json.dump({"datum": str(datetime.date.today()), "ändringar": changes, "status": status},
          open("changes.json", "w"), ensure_ascii=False, indent=1)
