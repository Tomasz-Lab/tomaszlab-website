/* Publication submission form (publications/submit.html): PubMed import, People matching,
   duplicate check, a local draft, and hand-off to GitHub as an issue (see .github/workflows). */
(() => {
  const form = document.getElementById('pub-form');
  if (!form) return;

  const $ = (id) => document.getElementById(id);
  const KEY = 'publication-draft';
  const EMPTY = { title: '', date: '', doi: '', pmid: '', abstract: '', authors: [], people: {} };
  let state = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  let people = [];
  let publications = [];

  /* ---------- helpers ---------- */
  const save = () => localStorage.setItem(KEY, JSON.stringify(state));
  const say = (id, msg, error = false) => {
    const el = $(id);
    el.textContent = msg;
    el.classList.toggle('is-error', error);
  };
  const clean = (s = '') => s.replace(/\s+/g, ' ').trim();
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
  const tokens = (s) => norm(s).split(/[^a-z]+/).filter(Boolean);
  const normDoi = (s = '') => s.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim().toLowerCase();
  const validDate = (s) => {
    if (!/^\d{4}(-\d{2}){0,2}$/.test(s)) return false;
    const [y, m = '01', d = '01'] = s.split('-');
    const dt = new Date(Date.UTC(+y, +m - 1, +d));
    return dt.getUTCMonth() === +m - 1 && dt.getUTCDate() === +d;
  };

  /* ---------- PubMed import (NCBI E-utilities, CORS enabled) ---------- */
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  // Turns a PubMed <PubDate>/<ArticleDate> into YYYY, YYYY-MM or YYYY-MM-DD.
  const xmlDate = (el) => {
    if (!el) return '';
    const medline = el.querySelector('MedlineDate')?.textContent ?? '';
    const y = el.querySelector('Year')?.textContent || medline.match(/\d{4}/)?.[0];
    if (!y) return '';
    const mo = el.querySelector('Month')?.textContent.trim() ?? '';
    const m = /^\d+$/.test(mo) ? +mo : MONTHS.indexOf(mo.slice(0, 3).toLowerCase()) + 1;
    if (!m) return y;
    const d = el.querySelector('Day')?.textContent.trim();
    return `${y}-${String(m).padStart(2, '0')}` + (d ? `-${d.padStart(2, '0')}` : '');
  };

  const importPubMed = async (pmid) => {
    const res = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml&id=${pmid}`);
    if (!res.ok) throw new Error(`PubMed did not answer (HTTP ${res.status}).`);
    const xml = new DOMParser().parseFromString(await res.text(), 'text/xml');
    const art = xml.querySelector('PubmedArticle');
    if (!art) throw new Error(`PubMed has no record for PMID ${pmid}.`);

    const text = (sel, root = art) => clean(root.querySelector(sel)?.textContent);
    const author = (a) => text('CollectiveName', a) || `${text('ForeName', a) || text('Initials', a)} ${text('LastName', a)}`.trim();

    return {
      pmid: text('MedlineCitation > PMID') || pmid,
      title: text('ArticleTitle').replace(/\.$/, ''),
      // Electronic date when PubMed has one (the earlier, usually online-first date), else the issue date.
      date: xmlDate(art.querySelector('ArticleDate[DateType="Electronic"]')) || xmlDate(art.querySelector('Journal > JournalIssue > PubDate')),
      doi: normDoi(art.querySelector('ArticleId[IdType="doi"], ELocationID[EIdType="doi"]')?.textContent),
      abstract: [...art.querySelectorAll('Abstract > AbstractText')].map((e) => {
        const label = e.getAttribute('Label');
        const t = clean(e.textContent);
        return label ? `${label.charAt(0)}${label.slice(1).toLowerCase()}: ${t}` : t;
      }).join(' '),
      authors: [...art.querySelectorAll('Article > AuthorList > Author')].map((a) => ({ name: author(a) })).filter((a) => a.name),
    };
  };

  /* ---------- People matching ---------- */
  // Suggests, per person, the author whose name shares their surname (and first name if possible).
  const suggestions = (authors) => {
    const map = {};
    for (const p of people) {
      const t = tokens(p.name);
      const hits = authors.map((a, i) => [i, tokens(a.name)]).filter(([, at]) => at.includes(t[t.length - 1]));
      const best = hits.find(([, at]) => at.includes(t[0])) ?? hits[0];
      if (best) map[p.slug] = best[0];
    }
    return map;
  };
  const suggestOne = (slug) => suggestions(state.authors)[slug] ?? null;

  const duplicateOf = () => {
    const pmid = state.pmid.trim();
    const doi = normDoi(state.doi);
    return publications.find((p) => (pmid && p.pmid === pmid) || (doi && normDoi(p.doi) === doi));
  };
  const showDuplicate = () => {
    const hit = duplicateOf();
    const el = $('pub-duplicate');
    el.hidden = !hit;
    el.textContent = hit ? `Already on the site as “${hit.title}” (same PMID or DOI). Submitting is blocked.` : '';
  };

  /* ---------- rendering ---------- */
  const renderAuthors = () => {
    $('pub-authors').replaceChildren(...state.authors.map((a, i) => {
      const li = document.createElement('li');
      li.className = 'pub-author-row';
      const input = Object.assign(document.createElement('input'), { type: 'text', value: a.name, placeholder: 'Forename Surname' });
      input.setAttribute('aria-label', `Author ${i + 1}`);
      input.addEventListener('input', () => { state.authors[i].name = input.value; renderLinks(); save(); });
      const remove = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-ghost btn-sm', textContent: 'Remove' });
      remove.addEventListener('click', () => removeAuthor(i));
      li.append(input, remove);
      return li;
    }));
  };

  const renderPeople = () => {
    $('pub-people').replaceChildren(...people.map((p) => {
      const li = document.createElement('li');
      li.dataset.search = norm(p.name);
      const label = document.createElement('label');
      const cb = Object.assign(document.createElement('input'), { type: 'checkbox', value: p.slug, checked: p.slug in state.people });
      cb.addEventListener('change', () => {
        if (cb.checked) state.people[p.slug] = suggestOne(p.slug);
        else delete state.people[p.slug];
        renderLinks();
        save();
      });
      const group = Object.assign(document.createElement('span'), { className: 'pub-group', textContent: p.group });
      label.append(cb, ` ${p.name}`, group);
      li.append(label);
      return li;
    }));
    filterPeople();
  };

  const filterPeople = () => {
    const q = norm($('pub-people-search').value.trim());
    for (const li of $('pub-people').children) li.hidden = !li.dataset.search.includes(q);
  };

  const renderLinks = () => {
    const ul = $('pub-links');
    const slugs = Object.keys(state.people);
    if (!slugs.length) {
      const li = document.createElement('li');
      li.textContent = 'Tick the people who are authors on this paper.';
      ul.replaceChildren(li);
      return;
    }
    ul.replaceChildren(...slugs.map((slug) => {
      const person = people.find((p) => p.slug === slug);
      const name = person?.name ?? slug;
      const li = document.createElement('li');
      li.className = 'pub-link-row';
      const label = Object.assign(document.createElement('span'), { textContent: `${name} matches` });
      const select = document.createElement('select');
      select.setAttribute('aria-label', `Author matching ${name}`);
      select.append(new Option('Choose the author…', ''));
      state.authors.forEach((a, i) => select.append(new Option(`${i + 1}. ${a.name || '(no name)'}`, String(i), false, state.people[slug] === i)));
      select.addEventListener('change', () => { state.people[slug] = select.value === '' ? null : +select.value; save(); });
      li.append(label, select);
      return li;
    }));
  };

  const renderAll = () => { renderAuthors(); renderPeople(); renderLinks(); showDuplicate(); };

  const syncFields = () => {
    form.querySelectorAll('[data-field]').forEach((el) => { el.value = state[el.dataset.field] ?? ''; });
  };

  const removeAuthor = (i) => {
    state.authors.splice(i, 1);
    for (const [slug, idx] of Object.entries(state.people)) {
      if (idx === i) state.people[slug] = null;
      else if (idx > i) state.people[slug] = idx - 1;
    }
    renderAll();
    save();
  };

  /* ---------- submission ---------- */
  const payload = () => ({
    title: clean(state.title),
    date: state.date.trim(),
    doi: normDoi(state.doi),
    pmid: state.pmid.trim(),
    abstract: clean(state.abstract),
    authors: state.authors.map((a, i) => ({
      name: clean(a.name),
      person: Object.keys(state.people).find((slug) => state.people[slug] === i) || '',
    })),
  });

  const validate = () => {
    const d = payload();
    const links = Object.values(state.people);
    if (!d.title) return 'Add a title.';
    if (!validDate(d.date)) return 'Date must be YYYY, YYYY-MM or YYYY-MM-DD, and a real date.';
    if (d.doi && !/^10\.\S+$/.test(d.doi)) return 'The DOI should start with 10.';
    if (d.pmid && !/^\d+$/.test(d.pmid)) return 'The PMID should be digits only.';
    if (!d.authors.length || d.authors.some((a) => !a.name)) return 'Every author needs a name. Remove empty rows.';
    if (links.some((v) => v === null)) return 'Choose the matching author for each selected person, or untick them.';
    if (new Set(links).size !== links.length) return 'Each author can match only one person.';
    if (duplicateOf()) return 'This publication is already on the site (same PMID or DOI).';
    return '';
  };

  // The bot reads this JSON from the issue. < > & are escaped so the comment can never end early.
  const issueBody = (d) => {
    const json = JSON.stringify(d).replace(/[<>&]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    return [
      '<!-- publication-submission -->',
      `<!-- data: ${json} -->`,
      '',
      `**${d.title}**`,
      `Authors: ${d.authors.map((a) => (a.person ? `${a.name} (profile: ${a.person})` : a.name)).join(', ')}`,
      `Date: ${d.date}`,
      d.doi && `DOI: ${d.doi}`,
      d.pmid && `PMID: ${d.pmid}`,
      '',
      'Submitted with the publications form. A bot checks permissions and opens a pull request.',
    ].filter(Boolean).join('\n');
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const error = validate();
    if (error) return say('pub-submit-status', error, true);

    const d = payload();
    const body = issueBody(d);
    const base = `https://github.com/${form.dataset.repo}/issues/new?labels=publication&title=${encodeURIComponent(`Publication: ${d.title}`.slice(0, 200))}`;
    const url = `${base}&body=${encodeURIComponent(body)}`;

    if (url.length <= 7500) {
      window.open(url, '_blank', 'noopener');
      return say('pub-submit-status', 'A GitHub issue opened in a new tab. Submit it there. The bot posts the pull request link on that issue. Your draft stays saved here until you clear it.');
    }
    // Too long for a link: open an empty issue and copy the text for pasting.
    window.open(base, '_blank', 'noopener');
    try {
      await navigator.clipboard.writeText(body);
      say('pub-submit-status', 'The entry is too long for a link, so the full text is copied to your clipboard. Paste it into the issue that just opened, then submit.');
    } catch {
      say('pub-submit-status', 'The entry is too long for a link and could not be copied. Your draft is saved here, so you can try again.', true);
    }
  });

  /* ---------- wiring ---------- */
  form.querySelectorAll('[data-field]').forEach((el) => el.addEventListener('input', () => {
    state[el.dataset.field] = el.value;
    save();
    if (el.dataset.field === 'pmid' || el.dataset.field === 'doi') showDuplicate();
  }));

  $('pub-import-btn').addEventListener('click', async () => {
    const pmid = ($('pub-import').value.match(/\d+/) || [])[0];
    if (!pmid) return say('pub-import-status', 'Paste a PubMed link or a PMID.', true);
    say('pub-import-status', 'Importing…');
    try {
      const r = await importPubMed(pmid);
      Object.assign(state, { title: r.title, date: r.date, doi: r.doi, pmid: r.pmid, abstract: r.abstract, authors: r.authors, people: {} });
      for (const p of people) {
        const idx = suggestions(r.authors)[p.slug];
        if (idx !== undefined) state.people[p.slug] = idx;
      }
      syncFields();
      renderAll();
      save();
      say('pub-import-status', `Imported ${r.authors.length} authors. Check the details below before submitting.`);
    } catch (err) {
      say('pub-import-status', `Import failed: ${err.message} Nothing was changed, so you can try again or enter the details by hand.`, true);
    }
  });

  $('pub-import').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); $('pub-import-btn').click(); }
  });

  $('pub-add-author').addEventListener('click', () => {
    state.authors.push({ name: '' });
    renderAll();
    save();
    $('pub-authors').lastElementChild?.querySelector('input')?.focus();
  });

  $('pub-people-search').addEventListener('input', filterPeople);

  $('pub-clear').addEventListener('click', () => {
    if (!confirm('Clear the form? Your saved draft will be deleted.')) return;
    state = structuredClone(EMPTY);
    localStorage.removeItem(KEY);
    $('pub-import').value = '';
    syncFields();
    renderAll();
    say('pub-submit-status', '');
    say('pub-import-status', '');
  });

  // Load the People and publication lists, then restore the draft.
  Promise.all([
    fetch(form.dataset.people).then((r) => r.json()),
    fetch(form.dataset.publications).then((r) => r.json()),
  ])
    .then(([p, pubs]) => { people = p; publications = pubs; })
    .catch(() => say('pub-submit-status', 'Could not load the People list. Reload the page to try again.', true))
    .finally(() => { syncFields(); renderAll(); });
})();
