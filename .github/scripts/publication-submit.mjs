// Publication submissions (issues from publications/submit.html).
// Modes: prepare (check permission, validate, write _publications/<slug>.md),
//        publish (commit, push, open pull request, link it on the issue),
//        report  (comment the failure on the issue).
import { readFileSync, writeFileSync, existsSync, readdirSync, appendFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [mode] = process.argv.slice(2);
const repo = process.env.GITHUB_REPOSITORY;
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const issue = event.issue;
const ERROR_FILE = '/tmp/publication-error.txt';
const STATE_FILE = '/tmp/publication.json';

const api = async (path, opts = {}) => {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...opts.headers,
    },
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status} on ${path}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
};
const comment = (body) => api(`/issues/${issue.number}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
const output = (k, v) => appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const q = (v) => JSON.stringify(v); // JSON strings are valid YAML double-quoted scalars

// Same rules as the form (assets/js/publication-form.js).
const validDate = (s) => {
  if (!/^\d{4}(-\d{2}){0,2}$/.test(s)) return false;
  const [y, m = '01', d = '01'] = s.split('-');
  const dt = new Date(Date.UTC(+y, +m - 1, +d));
  return dt.getUTCMonth() === +m - 1 && dt.getUTCDate() === +d;
};

async function prepare() {
  // Only people with write access may open publications.
  let permission = 'none';
  try { permission = (await api(`/collaborators/${issue.user.login}/permission`)).permission; } catch {}
  if (!['admin', 'maintain', 'write'].includes(permission)) {
    await comment(`Only people with write access to this repository can submit publications. Your access level is \`${permission}\`. Ask a maintainer to add you as a collaborator.`);
    return output('ok', 'false');
  }

  const m = /<!-- data: (\{.*\}) -->/s.exec(issue.body || '');
  if (!m) throw new Error('The submission data is missing from this issue.');
  const d = JSON.parse(m[1]);

  const errors = [];
  if (!d.title) errors.push('Add a title.');
  if (!validDate(d.date || '')) errors.push('The date must be YYYY, YYYY-MM or YYYY-MM-DD.');
  if (d.doi && !/^10\.\S+$/.test(d.doi)) errors.push('The DOI should start with 10.');
  if (d.pmid && !/^\d+$/.test(d.pmid)) errors.push('The PMID should be digits only.');
  if (!d.authors?.length || d.authors.some((a) => !a.name)) errors.push('Every author needs a name.');
  for (const a of d.authors ?? []) {
    if (a.person && !/^[a-z0-9-]+$/.test(a.person)) errors.push(`Invalid profile id "${a.person}".`);
    else if (a.person && !existsSync(`_members/${a.person}.md`)) errors.push(`No member profile "${a.person}".`);
  }
  if (errors.length) throw new Error(errors.join(' '));

  // Duplicate check: PMID or DOI already in _publications/.
  const dir = '_publications';
  const existing = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => readFileSync(`${dir}/${f}`, 'utf8')) : [];
  const dup = existing.find((t) => (d.pmid && t.includes(`\npmid: ${q(d.pmid)}\n`)) || (d.doi && t.includes(`\ndoi: ${q(d.doi)}\n`)));
  if (dup) throw new Error('This publication is already on the site (same PMID or DOI).');

  const slug = d.pmid ? `pmid-${d.pmid}` : d.doi ? `doi-${slugify(d.doi)}` : `${slugify(d.title)}-${d.date.slice(0, 4)}`;
  const path = `${dir}/${slug}.md`;
  if (existsSync(path)) throw new Error(`An entry named ${slug}.md already exists.`);

  const lines = [
    '---',
    `title: ${q(d.title)}`,
    'authors:',
    ...d.authors.flatMap((a) => [`  - name: ${q(a.name)}`, ...(a.person ? [`    person: ${q(a.person)}`] : [])]),
    `pub_date: ${q(d.date)}`,
    ...(d.doi ? [`doi: ${q(d.doi)}`] : []),
    ...(d.pmid ? [`pmid: ${q(d.pmid)}`] : []),
    ...(d.abstract ? [`abstract: ${q(d.abstract)}`] : []),
    '---',
    '',
  ];
  mkdirSync(dir, { recursive: true }); // git does not track an empty _publications/ on a fresh checkout
  writeFileSync(path, lines.join('\n'));
  writeFileSync(STATE_FILE, JSON.stringify({ slug, title: d.title }));
  output('ok', 'true');
}

async function publish() {
  const { slug, title } = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  const branch = `publication/${slug}`;
  const git = (...args) => execFileSync('git', args, { stdio: 'inherit' });
  git('config', 'user.name', 'publications-bot');
  git('config', 'user.email', 'publications-bot@users.noreply.github.com');
  git('checkout', '-b', branch);
  git('add', `_publications/${slug}.md`);
  git('commit', '-m', `Add publication: ${title}`);
  git('push', '--force', 'origin', `HEAD:refs/heads/${branch}`); // force so a retry after a failed run can overwrite the branch

  // Reuse an open PR from an earlier run (an edited issue updates the branch, not a second PR).
  const owner = repo.split('/')[0];
  const [open] = await api(`/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`);
  const pr = open || await api('/pulls', {
    method: 'POST',
    body: JSON.stringify({
      title: `Add publication: ${title}`.slice(0, 250),
      head: branch,
      base: 'main',
      body: `Submitted from #${issue.number} by @${issue.user.login}.\n\nCheck the metadata and the profile links. Merging publishes the entry once the site rebuilds.`,
    }),
  });
  await comment(`Pull request ${open ? 'updated' : 'opened'} for review: ${pr.html_url}`);
}

async function report() {
  const err = existsSync(ERROR_FILE) ? readFileSync(ERROR_FILE, 'utf8') : 'The workflow failed before the pull request was opened.';
  const run = `${process.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  await comment(`The pull request could not be opened, so nothing was published.\n\n${err}\n\nSee the [workflow log](${run}). Your entry is still in this issue. Edit the issue description (any change) to try again.`);
}

const steps = { prepare, publish, report };
steps[mode]().catch((e) => {
  if (mode === 'prepare') writeFileSync(ERROR_FILE, e.message);
  console.error(e);
  process.exitCode = 1;
});
