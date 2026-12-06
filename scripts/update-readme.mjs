// README proje tablolarını GitHub verisinden üretir.
// - Öne Çıkan: yıldızı olan public, fork olmayan repolar (yıldıza göre sıralı)
// - Diğer Projeler: yıldızı olmayan repolardan kod boyutuna göre ilk 5 (büyükten küçüğe)
// Çıktı README.md içindeki <!-- PROJECTS:START --> ... <!-- PROJECTS:END --> arasına yazılır.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const USER = "orayyilmaz16";
const OTHERS_LIMIT = 5;
const README = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "README.md");
const START = "<!-- PROJECTS:START -->";
const END = "<!-- PROJECTS:END -->";

const headers = { Accept: "application/vnd.github+json", "User-Agent": "readme-sync" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function fetchRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/users/${USER}/repos?per_page=100&type=owner&page=${page}`, { headers });
    if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
    const batch = await res.json();
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos.filter((r) => !r.fork && !r.private && r.name !== USER);
}

const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ").trim();

const META = JSON.parse(await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "project-meta.json"), "utf8"));

function techCell(r) {
  const tags = META[r.name]?.tags ?? [];
  const parts = [];
  if (r.language) parts.push(`\`${r.language}\``);
  for (const t of [...tags, ...(r.topics ?? [])].slice(0, 5)) parts.push(`\`${t}\``);
  return parts.join(" ") || "—";
}

function titleOf(r) {
  return esc(r.name);
}

function descCell(r) {
  const d = esc(r.description || META[r.name]?.description);
  return d || "_Açıklama eklenmedi_";
}

function row(r) {
  const star = `![stars](https://img.shields.io/github/stars/${USER}/${r.name}?style=flat-square&label=%E2%AD%90&color=yellow)`;
  return `| [**${titleOf(r)}**](${r.html_url}) | ${star} | ${descCell(r)} | ${techCell(r)} |`;
}

function table(rows) {
  const head = "| Proje | Yıldız | Açıklama | Teknoloji |\n|:-:|:-:|:-:|:-:|";
  return rows.length ? `${head}\n${rows.map(row).join("\n")}` : "_Henüz gösterilecek proje yok._";
}

const repos = await fetchRepos();
const starred = repos
  .filter((r) => r.stargazers_count > 0)
  .sort((a, b) => b.stargazers_count - a.stargazers_count || b.size - a.size);
const others = repos
  .filter((r) => r.stargazers_count === 0)
  .sort((a, b) => b.size - a.size)
  .slice(0, OTHERS_LIMIT);

const block = [
  START,
  `<div align="center">`,
  ``,
  `#### ⭐ Öne Çıkan Projeler`,
  `<sub>Yıldız alan public repolar · yıldıza göre sıralı</sub>`,
  ``,
  table(starred),
  ``,
  `#### 🧪 Diğer Projeler`,
  `<sub>Kod boyutuna göre ilk ${OTHERS_LIMIT} proje</sub>`,
  ``,
  table(others),
  ``,
  `👉 *Tüm projeler: [GitHub Repositories](https://github.com/${USER}?tab=repositories)*`,
  ``,
  `</div>`,
  END,
].join("\n");

const current = await readFile(README, "utf8");
const pattern = new RegExp(`${START}[\\s\\S]*?${END}`);
if (!pattern.test(current)) throw new Error(`README.md içinde ${START} / ${END} işaretçileri bulunamadı.`);
let next = current.replace(pattern, () => block);

// Başlık: GitHub profil bio'su (bio boşsa mevcut başlık korunur)
const userRes = await fetch(`https://api.github.com/users/${USER}`, { headers });
if (!userRes.ok) throw new Error(`GitHub API ${userRes.status}: ${await userRes.text()}`);
const bio = ((await userRes.json()).bio ?? "").replace(/\s+/g, " ").trim();
const bioPattern = /<!-- BIO:START -->[\s\S]*?<!-- BIO:END -->/;
if (bio && bioPattern.test(next)) {
  next = next.replace(bioPattern, () => `<!-- BIO:START -->\n### ${bio}\n<!-- BIO:END -->`);
}

// Kısa tanıtım ve Hakkımda: scripts/profile.json (LinkedIn'e göre elle güncellenen tek kaynak)
const PROFILE = JSON.parse(await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "profile.json"), "utf8"));
function fillBlock(text, name, body) {
  const re = new RegExp(`<!-- ${name}:START -->[\\s\\S]*?<!-- ${name}:END -->`);
  if (!re.test(text)) throw new Error(`README.md içinde ${name} işaretçileri bulunamadı.`);
  return text.replace(re, () => `<!-- ${name}:START -->\n${body}\n<!-- ${name}:END -->`);
}
next = fillBlock(next, "INTRO", `### 🎯 ${PROFILE.tanitim}`);
next = fillBlock(next, "ABOUT", PROFILE.hakkimda.map((h) => `- ${h.emoji} **${h.baslik}:** ${h.metin}`).join("\n"));

if (next === current) {
  console.log("README projeleri zaten güncel.");
} else {
  await writeFile(README, next, "utf8");
  console.log(`README güncellendi: ${starred.length} öne çıkan, ${others.length} diğer proje.`);
}
