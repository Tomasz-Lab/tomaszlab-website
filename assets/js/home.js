/* Home page: seminar schedule (Google Sheet) and photo carousel. */
(() => {
  /* ---------- Seminar schedule ---------- */
  const section = document.getElementById('seminars');
  const upcomingEl = document.getElementById('seminars-upcoming');
  const previousEl = document.getElementById('seminars-previous');
  const TZ = 'Europe/Warsaw';

  // Sortable number yyyymmddhhmm from "dd.mm.yyyy HH:MM" (wall-clock time in Warsaw).
  const parseDate = (text) => {
    const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(String(text || '').trim());
    if (!m) return null;
    const [d, mo, y] = [+m[1], +m[2], +m[3]];
    const hasTime = m[4] !== undefined;
    const [h, mi] = hasTime ? [+m[4], +m[5]] : [0, 0];
    return { d, mo, y, h, mi, hasTime, key: Date.UTC(y, mo - 1, d, h, mi) / 6e4 }; // minutes, sortable
  };

  // Current Warsaw wall-clock time, in the same minutes unit as parseDate().
  const nowKey = () => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }).formatToParts(new Date()).map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) / 6e4;
  };

  const formatDate = (s) => {
    const day = new Date(Date.UTC(s.y, s.mo - 1, s.d)).toLocaleDateString('en-GB', {
      timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    });
    return s.hasTime ? `${day}, ${String(s.h).padStart(2, '0')}:${String(s.mi).padStart(2, '0')}` : day;
  };

  // Both sources (live JSON, build snapshot) are normalised to {name, title, date}.
  const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const normalise = (rows) =>
    rows
      .map((r) => ({ name: clean(r.name), title: clean(r.title), date: parseDate(r.date) }))
      .filter((r) => r.date && (r.name || r.title));

  let seminars = [];

  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text });

  const fill = (ul, items, emptyText) => {
    ul.replaceChildren();
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'seminar-empty';
      li.textContent = emptyText;
      ul.append(li);
      return;
    }
    for (const s of items) {
      // Line 1: "date time | Name Surname"; line 2: title.
      const head = el('span', 'seminar-head');
      head.append(el('span', 'seminar-date', formatDate(s.date)));
      if (s.name) {
        const sep = el('span', 'seminar-sep', '|');
        sep.setAttribute('aria-hidden', 'true');
        head.append(sep, el('span', 'seminar-name', s.name));
      }
      const li = document.createElement('li');
      li.append(head);
      if (s.title) li.append(el('span', 'seminar-what', s.title));
      ul.append(li);
    }
  };

  // Runs on a timer too, so seminars move to "previous" without a refresh of the data.
  const render = () => {
    const now = nowKey();
    // Timed seminars stay upcoming until 2 hours after their start; date-only ones until midnight.
    const endKey = (s) => s.date.key + (s.date.hasTime ? 120 : 1440);
    const upcoming = seminars.filter((s) => endKey(s) > now).sort((a, b) => a.date.key - b.date.key);
    const previous = seminars.filter((s) => endKey(s) <= now).sort((a, b) => b.date.key - a.date.key);
    fill(upcomingEl, upcoming, 'No upcoming seminars scheduled.');
    fill(previousEl, previous, 'No previous seminars yet.');
  };

  const fromSnapshot = () => {
    try {
      const rows = JSON.parse(document.getElementById('seminars-snapshot').textContent) || [];
      return normalise(rows.map((r) => ({
        name: r['Name and Surname'], title: r['Presentation title'], date: r['Presentation date'],
      })));
    } catch {
      return [];
    }
  };

  // Date cells arrive as "Date(2026,11,18,10,0,0)" (month is 0-based); text cells as plain strings.
  const gvizDate = (cell) => {
    const m = /^Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+))?/.exec(cell?.v ?? '');
    if (!m) return cell?.f ?? cell?.v;
    const p = (x) => String(x).padStart(2, '0');
    return `${p(m[3])}.${p(+m[2] + 1)}.${m[1]}` + (m[4] !== undefined ? ` ${p(m[4])}:${p(m[5])}` : '');
  };

  // gviz JSON, limited to columns B (name), D (title), G (date) so emails are never downloaded.
  const fetchLive = async () => {
    const q = encodeURIComponent('select B,D,G');
    const url = `https://docs.google.com/spreadsheets/d/${section.dataset.sheetId}/gviz/tq?tqx=out:json&headers=1&tq=${q}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const text = await res.text();
    const table = JSON.parse(text.slice(text.indexOf('(') + 1, text.lastIndexOf(')'))).table;
    const col = (label) => table.cols.findIndex((c) => c.label === label);
    const [n, t, d] = ['Name and Surname', 'Presentation title', 'Presentation date'].map(col);
    if (n < 0 || t < 0 || d < 0) throw new Error('unexpected columns');
    const rows = normalise(table.rows.map((r) => ({
      name: r.c[n]?.v, title: r.c[t]?.v, date: gvizDate(r.c[d]),
    })));
    if (table.rows.length && !rows.length) throw new Error('no parsable rows'); // keep the snapshot
    return rows;
  };

  if (section && upcomingEl && previousEl) {
    seminars = fromSnapshot();
    render();
    const refresh = () =>
      fetchLive().then((rows) => { seminars = rows; render(); }).catch(() => {}); // keep the snapshot on failure
    refresh();
    setInterval(render, 30 * 1000);
    setInterval(refresh, 10 * 60 * 1000);
  }

  /* ---------- Photo carousel ---------- */
  // One photo at a time, cross-faded. A single timer advances it at a fixed interval.
  const carousel = document.querySelector('[data-carousel]');
  if (!carousel) return;

  const slides = [...carousel.querySelectorAll('.carousel-slide')];
  const dotsEl = carousel.querySelector('.carousel-dots');
  const INTERVAL = 10000;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let index = 0;
  let timer;
  let hovering = false;
  let focused = false;

  const show = (i) => {
    index = (i + slides.length) % slides.length;
    slides.forEach((el, n) => {
      el.classList.toggle('is-active', n === index);
      el.setAttribute('aria-hidden', String(n !== index));
    });
    [...dotsEl.children].forEach((b, n) => b.classList.toggle('is-active', n === index));
  };

  // Always clears the old timer first, so timers can never stack up.
  const schedule = () => {
    clearInterval(timer);
    if (!reduceMotion && !hovering && !focused && !document.hidden) {
      timer = setInterval(() => show(index + 1), INTERVAL);
    }
  };
  const go = (i) => { show(i); schedule(); }; // manual change restarts the full interval

  slides.forEach((_, n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'carousel-dot';
    b.setAttribute('aria-label', `Show photo ${n + 1}`);
    b.addEventListener('click', () => go(n));
    dotsEl.append(b);
  });

  carousel.querySelector('.carousel-prev').addEventListener('click', () => go(index - 1));
  carousel.querySelector('.carousel-next').addEventListener('click', () => go(index + 1));
  carousel.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { go(index - 1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { go(index + 1); e.preventDefault(); }
  });

  // Swipe on touch screens.
  let startX = null;
  carousel.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
  carousel.addEventListener('touchend', (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    startX = null;
    if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
  }, { passive: true });

  // Pause while hovered or keyboard-focused; resume with a full interval.
  carousel.addEventListener('mouseenter', () => { hovering = true; schedule(); });
  carousel.addEventListener('mouseleave', () => { hovering = false; schedule(); });
  carousel.addEventListener('focusin', (e) => { focused = e.target.matches(':focus-visible'); schedule(); });
  carousel.addEventListener('focusout', () => { focused = false; schedule(); });
  document.addEventListener('visibilitychange', schedule);

  show(0);
  schedule();
})();
