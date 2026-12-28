import {readFile, realpath} from "node:fs/promises";
import {resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";
import {Axioma, version, base, check, decode, digest} from "./axioma.mjs";

export async function openAxioma(directory = fileURLToPath(new URL("../", import.meta.url))) {
  const root = await realpath(directory), docs = new Map(), json = new Map(), seen = new Set();
  const manifest = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
  check(manifest.version === version, "version");
  for (const entry of manifest.files) {
    const p = entry.path;
    check(/^[A-Za-z0-9_./-]+$/.test(p) && !p.split("/").includes("..") && !seen.has(p), p);
    seen.add(p);
    const path = await realpath(resolve(root, p));
    check(path.startsWith(root + sep), p);
    const data = await readFile(path);
    check(entry.url === base + p && entry.bytes === data.length && await digest(data) === entry.sha256, p);
    if (p.startsWith("corpus/") && p !== "corpus/README.md") docs.set(p, data);
    if (["graph.json", "silentium.json", "decisions.json"].includes(p)) json.set(p, JSON.parse(decode(data)));
  }
  return new Axioma(json.get("graph.json"), json.get("silentium.json"), docs, json.get("decisions.json"));
}
