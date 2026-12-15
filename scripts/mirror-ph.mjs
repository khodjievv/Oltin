// Copies Poly Haven (CC0) models into public/ph so the site loads them from its own server:
//   node scripts/mirror-ph.mjs sofa_02 Sofa_01 ...
// Writes public/ph/<id>.json (the same shape as Poly Haven's files API, pointing at /ph/...) and the 1k glTF, .bin and textures.
import fs from 'node:fs';
import path from 'node:path';
const out = path.resolve('public/ph');
for (const id of process.argv.slice(2)) {
  const f = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  const g = f.gltf['1k'].gltf;
  const dir = path.join(out, id);
  fs.mkdirSync(path.join(dir, 'textures'), { recursive: true });
  const save = async (url, rel) => {
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), buf);
    return buf.length;
  };
  const main = path.basename(new URL(g.url).pathname);
  let size = await save(g.url, main);
  const include = {};
  for (const [rel, v] of Object.entries(g.include || {})) {
    size += await save(v.url, rel);
    include[rel] = { url: `/ph/${id}/${rel}` };
  }
  fs.writeFileSync(path.join(out, `${id}.json`), JSON.stringify({ gltf: { '1k': { gltf: { url: `/ph/${id}/${main}`, include } } } }));
  console.log(id.padEnd(28), (size / 1e6).toFixed(2), 'MB');
}
