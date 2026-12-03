// Weekly publication sync from OpenAlex, driven by the `orcid:` field in _members/*.md.
// Modes: sync    (write new _publications/<slug>.md files; sets the `added` output),
//        publish (commit, push branch `publication-sync`, open or update one pull request).
import { readFileSync, writeFileSync, existsSync, readdirSync, appendFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [mode] = process.argv.slice(2);
const STATE_FILE = '/tmp/publication-sync.json';
const BRANCH = 'publication-sync';
const SKIP_TYPES = new Set(['paratext', 'peer-review', 'erratum', 'retraction', 'correction']);
const KIND = { preprint: 'preprint', dataset: 'dataset' }; // every other OpenAlex type is listed as an article

const q = JSON.stringify; // JSON strings are valid YAML double-quoted scalars
const output = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const oa = async (path, params = {}) => { // OpenAlex GET with the optional API key
  const u = new URL(`https://api.openalex.org${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (process.env.OPENALEX_API_KEY) u.searchParams.set('api_key', process.env.OPENALEX_API_KEY);
  const res = await fetch(u);
  if (!res.ok) throw new Error(`OpenAlex ${res.status} on ${path}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
};
const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
// Comparison key for names and titles: lower case, no diacritics (ł has none to strip), letters and digits only.
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();
const clean = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

// Top-level `key: value` pairs of a file's front matter (our files use JSON-quoted or plain scalars).
const unquote = (v) => { try { return JSON.parse(v.trim()); } catch { return v.trim().replace(/^['"]|['"]$/g, ''); } };
const frontMatter = (text) => Object.fromEntries(
  [...(/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '').matchAll(/^(\w+):[ \t]*(.+)$/gm)].map(([, k, v]) => [k, unquote(v)]),
);
const readDir = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')) : []);

async function sync() {
  // People: slug, name, ORCID (a pasted https://orcid.org/... URL is accepted).
  const people = readDir('_members').map((f) => {
    const d = frontMatter(readFileSync(`_members/${f}`, 'utf8'));
    return { slug: f.slice(0, -3), name: d.name || '', orcid: (d.orcid || '').replace(/^https?:\/\/orcid\.org\//, '') };
  });
  for (const p of people.filter((x) => x.orcid && !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(x.orcid))) {
    console.warn(`Ignoring invalid ORCID "${p.orcid}" for ${p.slug}.`);
  }
  const byOrcid = new Map(people.filter((p) => /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(p.orcid)).map((p) => [p.orcid, p]));
  const byName = new Map(people.filter((p) => p.name).map((p) => [norm(p.name), p]));
  if (!byOrcid.size) { console.log('No ORCIDs in _members/. Nothing to do.'); return output('added', 0); }

  // What the site already has (by DOI, PMID or title), plus the reviewer's ignore list.
  const have = { doi: new Set(), pmid: new Set(), title: new Set(), slug: new Set() };
  for (const f of readDir('_publications')) {
    const d = frontMatter(readFileSync(`_publications/${f}`, 'utf8'));
    have.slug.add(f.slice(0, -3));
    if (d.doi) have.doi.add(d.doi.toLowerCase());
    if (d.pmid) have.pmid.add(d.pmid);
    if (d.title) have.title.add(norm(d.title));
  }
  const ignored = new Set(
    (existsSync('_data/publication_ignore.yml') ? readFileSync('_data/publication_ignore.yml', 'utf8') : '')
      .split('\n').map((l) => /^\s*-\s*(.+?)\s*$/.exec(l)?.[1]).filter(Boolean)
      .map((v) => unquote(v).toLowerCase().replace(/^https?:\/\/(doi|openalex)\.(org)\//, '')),
  );

  // All works for all ORCIDs (one OR query, paged).
  const works = [];
  for (let cursor = '*'; cursor; ) {
    const p = new URLSearchParams({
      filter: `author.orcid:${[...byOrcid.keys()].join('|')}`, 'per-page': '200', cursor,
      select: 'id,doi,title,publication_date,type,is_retracted,ids,authorships,abstract_inverted_index,primary_location',
    });
    if (process.env.OPENALEX_API_KEY) p.set('api_key', process.env.OPENALEX_API_KEY);
    const res = await fetch(`https://api.openalex.org/works?${p}`);
    if (!res.ok) throw new Error(`OpenAlex ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = await res.json();
    works.push(...j.results);
    cursor = j.results.length ? j.meta.next_cursor : null;
  }

  // Published versions first so a preprint of the same title is skipped as a duplicate.
  works.sort((a, b) => (a.type === 'preprint') - (b.type === 'preprint') || (b.publication_date || '').localeCompare(a.publication_date || ''));

  const added = [];
  mkdirSync('_publications', { recursive: true }); // git does not track an empty directory
  for (const w of works) {
    const title = clean(w.title || '');
    const doi = (w.doi || '').replace(/^https?:\/\/doi\.org\//, '').toLowerCase();
    const pmid = /(\d+)\/?$/.exec(w.ids?.pmid || '')?.[1] || '';
    const wid = w.id.replace('https://openalex.org/', '');
    const date = w.publication_date || '';
    const venue = clean(w.primary_location?.source?.display_name || '');
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date) || SKIP_TYPES.has(w.type) || w.is_retracted) continue;
    if (ignored.has(wid.toLowerCase()) || (doi && ignored.has(doi))) continue;
    if ((doi && have.doi.has(doi)) || (pmid && have.pmid.has(pmid)) || have.title.has(norm(title))) continue;

    const slug = pmid ? `pmid-${pmid}` : doi ? `doi-${slugify(doi)}` : wid.toLowerCase();
    if (have.slug.has(slug)) continue;
    if (KIND[w.type] === 'dataset' && w.authorships.length > 8) continue; // consortium dataset: left out

    // The works list stops at 100 authors; the single-work lookup returns them all.
    const authorships = w.authorships.length >= 100 ? (await oa(`/works/${wid}?select=authorships`)).authorships : w.authorships;

    // Authors as printed on the paper; matched to profiles by ORCID, then by exact name.
    const authors = authorships.map((a) => {
      const raw = clean(a.raw_author_name || '');
      const name = raw && !raw.includes(',') ? raw : clean(a.author?.display_name || raw);
      const orcid = (a.author?.orcid || '').replace(/^https?:\/\/orcid\.org\//, '');
      return { name, person: (byOrcid.get(orcid) || byName.get(norm(name)))?.slug };
    }).filter((a) => a.name);
    if (!authors.length) continue;

    // Abstract: OpenAlex stores a word -> positions index; fall back to PubMed.
    let abstract = '';
    if (w.abstract_inverted_index) {
      const words = [];
      for (const [word, pos] of Object.entries(w.abstract_inverted_index)) pos.forEach((i) => { words[i] = word; });
      abstract = clean(words.filter(Boolean).join(' ')).replace(/^abstract[\s:.-]+/i, '');
    } else if (pmid) {
      const res = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${pmid}&retmode=xml`);
      if (res.ok) abstract = clean([...(await res.text()).matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g)].map((m) => m[1]).join(' '));
      await sleep(400); // NCBI allows about 3 requests per second without a key
    }

    writeFileSync(`_publications/${slug}.md`, [
      '---',
      `title: ${q(title)}`,
      'authors:',
      ...authors.flatMap((a) => [`  - name: ${q(a.name)}`, ...(a.person ? [`    person: ${q(a.person)}`] : [])]),
      `pub_date: ${q(date)}`,
      `kind: ${q(KIND[w.type] || 'article')}`,
      ...(venue ? [`venue: ${q(venue)}`] : []),
      ...(doi ? [`doi: ${q(doi)}`] : []),
      ...(pmid ? [`pmid: ${q(pmid)}`] : []),
      ...(abstract ? [`abstract: ${q(abstract)}`] : []),
      '---',
      '',
    ].join('\n'));
    for (const k of ['doi', 'pmid']) if ({ doi, pmid }[k]) have[k].add({ doi, pmid }[k]);
    have.title.add(norm(title)); have.slug.add(slug);
    added.push({ slug, title, date, doi, people: [...new Set(authors.map((a) => a.person).filter(Boolean))] });
  }

  console.log(`${works.length} works found, ${added.length} new.`);
  writeFileSync(STATE_FILE, JSON.stringify(added));
  output('added', added.length);
}

async function publish() {
  const added = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const repo = process.env.GITHUB_REPOSITORY;
  const gh = async (path, opts = {}) => {
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      ...opts,
      headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!res.ok) throw new Error(`GitHub API ${res.status} on ${path}: ${await res.text()}`);
    return res.json();
  };
  const git = (...args) => execFileSync('git', args, { stdio: 'inherit' });
  git('config', 'user.name', 'publications-bot');
  git('config', 'user.email', 'publications-bot@users.noreply.github.com');
  git('checkout', '-B', BRANCH);
  git('add', '_publications');
  git('commit', '-m', `Add ${added.length} publication${added.length === 1 ? '' : 's'} from OpenAlex`);
  git('push', '--force', 'origin', `HEAD:refs/heads/${BRANCH}`); // always rebuilt from main, so a stale branch is simply replaced

  const body = [
    'Found through the ORCIDs in `_members/` (OpenAlex). Check the authors and profile links, delete any file that does not belong, then merge.',
    'To stop a rejected paper from coming back, add its DOI to `_data/publication_ignore.yml`.',
    '',
    ...added.map((a) => `- ${a.title} (${a.date})${a.doi ? ` — [DOI](https://doi.org/${a.doi})` : ''}${a.people.length ? ` — ${a.people.join(', ')}` : ''}`),
  ].join('\n');
  const title = `Add ${added.length} publication${added.length === 1 ? '' : 's'} from OpenAlex`;
  const [open] = await gh(`/pulls?state=open&head=${repo.split('/')[0]}:${BRANCH}`);
  const pr = open
    ? await gh(`/pulls/${open.number}`, { method: 'PATCH', body: JSON.stringify({ title, body }) })
    : await gh('/pulls', { method: 'POST', body: JSON.stringify({ title, head: BRANCH, base: 'main', body }) });
  console.log(`Pull request: ${pr.html_url}`);
}

({ sync, publish })[mode]().catch((e) => { console.error(e); process.exitCode = 1; });
