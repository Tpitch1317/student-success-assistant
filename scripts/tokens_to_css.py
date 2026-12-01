import json, sys
t = json.load(open(sys.argv[1], encoding="utf-8")); font_url = sys.argv[3] if len(sys.argv) > 3 else "fonts/PlusJakartaSans-Variable.woff2"
themes = [x["id"] for x in t["color"]["themes"]]
def block(theme):
    out = []
    for tok in t["color"]["tokens"] + t.get("shadow", {}).get("tokens", []):
        v = tok["value"]; v = v if isinstance(v, str) else v.get(theme, v[themes[0]])
        out.append(f"  --{tok['name']}: {v};")
    return "\n".join(out)
f = t["type"]["fonts"][0]
css = [f"/* {t['name']}: generated from tokens.json */",
 f"@font-face {{ font-family: \"{f['family']}\"; src: url(\"{font_url}\") format(\"woff2\"); font-weight: {f['weight']}; font-style: normal; font-display: swap; }}",
 ":root, [data-theme=\"light\"] {\n" + block("light") + "\n}",
 "@media (prefers-color-scheme: dark) {\n  :root:not([data-theme=\"light\"]) {\n" + block("dark").replace("\n  ", "\n    ").replace("  --", "    --", 1) + "\n  }\n}",
 "[data-theme=\"dark\"] {\n" + block("dark") + "\n}",
 ":root {\n" + "\n".join(f"  --{x['name']}: {x['value']};" for fam in ("spacing","radius") for x in t[fam]["tokens"]) +
 "\n" + "\n".join(f"  --font-{k}: {v};" for k, v in t["type"]["families"].items()) + "\n}"]
open(sys.argv[2], "w", encoding="utf-8").write("\n".join(css) + "\n")
