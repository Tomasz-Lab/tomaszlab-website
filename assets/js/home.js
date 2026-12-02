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
      const li = document.createElement('li');
      const when = document.createElement('span');
      when.className = 'seminar-date';
      when.textContent = formatDate(s.date);
      const what = document.createElement('span');
      what.className = 'seminar-what';
      what.textContent = [s.name, s.title].filter(Boolean).join(' · ');
      li.append(when, what);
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
  const carousel = document.querySelector('[data-carousel]');
  if (!carousel) return;

  const track = carousel.querySelector('.carousel-track');
  const slides = [...track.children];
  const dotsEl = carousel.querySelector('.carousel-dots');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer;

  const step = () => (slides[1] ? slides[1].offsetLeft - slides[0].offsetLeft : track.clientWidth);
  const maxIndex = () => Math.max(0, Math.round((track.scrollWidth - track.clientWidth) / step()));
  const current = () => Math.min(maxIndex(), Math.round(track.scrollLeft / step()));
  const goTo = (i) =>
    track.scrollTo({ left: i * step(), behavior: reduceMotion ? 'auto' : 'smooth' });
  const move = (dir) => {
    const next = current() + dir;
    goTo(next > maxIndex() ? 0 : next < 0 ? maxIndex() : next);
  };

  const buildDots = () => {
    dotsEl.replaceChildren(...Array.from({ length: maxIndex() + 1 }, (_, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'carousel-dot';
      b.setAttribute('aria-label', `Go to photo ${i + 1}`);
      b.addEventListener('click', () => { goTo(i); restart(); });
      return b;
    }));
    markDot();
  };
  const markDot = () =>
    [...dotsEl.children].forEach((b, i) => b.classList.toggle('is-active', i === current()));

  // Autoplay pauses while the visitor hovers, focuses, or touches the carousel; off for reduced motion.
  const stop = () => clearInterval(timer);
  const start = () => { if (!reduceMotion) timer = setInterval(() => move(1), 10000); };
  const restart = () => { stop(); start(); };

  carousel.querySelector('.carousel-prev').addEventListener('click', () => { move(-1); restart(); });
  carousel.querySelector('.carousel-next').addEventListener('click', () => { move(1); restart(); });
  track.addEventListener('scroll', () => requestAnimationFrame(markDot), { passive: true });
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { move(-1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { move(1); e.preventDefault(); }
  });
  ['mouseenter', 'focusin', 'touchstart'].forEach((ev) => carousel.addEventListener(ev, stop, { passive: true }));
  ['mouseleave', 'focusout', 'touchend'].forEach((ev) => carousel.addEventListener(ev, start, { passive: true }));
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : restart()));
  window.addEventListener('resize', buildDots);

  buildDots();
  start();
})();
