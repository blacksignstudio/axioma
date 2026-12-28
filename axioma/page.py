"""Build the browser version. One HTML file, no server and no network requests."""
import json


def render(axioma):
    axioma.audit()
    scripts = ["js/axioma.mjs", "web/daylight.mjs", "web/inquiry.mjs", "web/app.mjs"]
    code = "\n".join(axioma.files[k].decode() for k in scripts)
    if "</script" in code.lower():
        raise ValueError("Unexpected closing element")
    paths = sorted({u["path"] for u in axioma.units.values() if u["kind"] == "node"})
    docs = {p: axioma.files[p].decode() for p in paths}
    ordered = sorted(axioma.files.items())
    guides = {k: v.decode() for k, v in ordered if k.startswith("silentium/") and k.endswith(".md")}
    payload = dict(graph=axioma.graph, fields=axioma.fields, decisions=axioma.decisions, docs=docs, guides=guides,
                   example=json.loads(axioma.files["examples/review.json"]),
                   licenses={k: v.decode() for k, v in ordered
                             if k.startswith("LICENSES/") or k in ("LICENSE", "NOTICE")})
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    page = axioma.files["web/template.html"].decode()
    face = "".join(axioma.files["fonts/montserrat.woff2.txt"].decode("ascii").split())
    page = page.replace("/* FONT */", face)
    return page.replace("/* APPLICATION */", code).replace("<!-- PAYLOAD -->", data).encode()


def export(axioma, path):
    if path.suffix.lower() != ".html":
        raise ValueError("Choose a path that ends in .html")
    data = render(axioma)
    with path.open("xb") as out:
        out.write(data)
