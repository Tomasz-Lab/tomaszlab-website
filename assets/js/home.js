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

  const posterUrl = (value) => {
    try {
      const url = new URL(String(value ?? '').trim());
      return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  };

  // Both sources (live JSON, build snapshot) use the same seminar fields.
  const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const normalise = (rows) =>
    rows
      .map((r) => ({
        name: clean(r.name), title: clean(r.title), date: parseDate(r.date), poster: posterUrl(r.poster),
      }))
      .filter((r) => r.date && (r.name || r.title));

  let seminars = [];

  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text });

  const driveThumbnail = (url) => {
    const { hostname, pathname, searchParams } = new URL(url);
    if (hostname !== 'drive.google.com') return null;
    const id = /^\/file\/d\/([\w-]+)(?:\/|$)/.exec(pathname)?.[1] ?? searchParams.get('id');
    if (!id) return null;
    const params = new URLSearchParams({ id, sz: 'w900' });
    const resourceKey = searchParams.get('resourcekey');
    if (resourceKey) params.set('resourcekey', resourceKey);
    return `https://drive.google.com/thumbnail?${params}`;
  };

  const renderPoster = async (url) => {
    const thumbnail = driveThumbnail(url);
    if (thumbnail) {
      const image = new Image();
      image.alt = '';
      image.src = thumbnail;
      await image.decode();
      return image;
    }

    const library = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438';
    const pdfjs = await import(`${library}/build/pdf.mjs`);
    pdfjs.GlobalWorkerOptions.workerSrc = `${library}/build/pdf.worker.mjs`;
    const task = pdfjs.getDocument({ url, wasmUrl: `${library}/wasm/` });
    try {
      const pdf = await task.promise;
      const page = await pdf.getPage(1);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 900 / Math.max(size.width, size.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      return canvas;
    } finally {
      await task.destroy();
    }
  };

  const preview = el('div', 'seminar-poster-preview');
  preview.setAttribute('aria-hidden', 'true');
  let activePoster;

  const hidePoster = () => {
    activePoster = null;
    preview.remove();
  };

  const positionPoster = () => {
    if (!activePoster) return;
    const { link } = activePoster;
    const anchor = link.getBoundingClientRect();
    const margin = 8;
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const scroll = link.closest('.seminar-scroll').getBoundingClientRect();
    if (anchor.bottom < Math.max(0, scroll.top) || anchor.top > Math.min(height, scroll.bottom)) {
      hidePoster();
      return;
    }
    const { offsetWidth, offsetHeight } = preview;
    const left = Math.max(margin, Math.min(anchor.left, width - offsetWidth - margin));
    const below = anchor.bottom + margin;
    const top = below + offsetHeight + margin <= height ? below : anchor.top - offsetHeight - margin;
    preview.style.left = `${left}px`;
    preview.style.top = `${Math.max(margin, Math.min(top, height - offsetHeight - margin))}px`;
  };

  const showPoster = async (link) => {
    if (activePoster?.link === link) return;
    const request = { link };
    activePoster = request;
    preview.textContent = 'Open seminar poster';
    document.body.append(preview);
    positionPoster();
    try {
      const poster = await renderPoster(link.href);
      if (activePoster !== request) return;
      preview.replaceChildren(poster);
      positionPoster();
    } catch {
      // The original link still opens when a preview is unavailable.
    }
  };

  const posterLink = (url) => {
    const link = el('a', 'seminar-poster');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', 'View seminar poster');
    link.innerHTML = `
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="2"/>
        <circle cx="15.5" cy="9" r="1.5"/>
        <path d="m3 17 6-6 5 5 2.5-2.5L21 18"/>
      </svg>`;
    let hovering = false;
    const hideIfIdle = () => {
      if (activePoster?.link === link && !hovering && !link.matches(':focus-visible')) hidePoster();
    };
    link.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch') return;
      hovering = true;
      showPoster(link);
    });
    link.addEventListener('pointerleave', () => {
      hovering = false;
      hideIfIdle();
    });
    link.addEventListener('focus', () => {
      if (link.matches(':focus-visible')) showPoster(link);
    });
    link.addEventListener('blur', hideIfIdle);
    return link;
  };

  const renderedLists = new WeakMap();
  const fill = (ul, items, emptyText) => {
    // Keep focus and any open preview in place when the timer finds the same rows.
    const signature = JSON.stringify(items);
    if (renderedLists.get(ul) === signature) return;
    renderedLists.set(ul, signature);
    if (activePoster && ul.contains(activePoster.link)) hidePoster();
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
        const name = el('span', 'seminar-name', s.name);
        if (s.poster) name.append(posterLink(s.poster));
        head.append(sep, name);
      } else if (s.poster) {
        head.append(posterLink(s.poster));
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
        poster: r['Poster link'],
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

  // Fetch only the four public schedule columns, excluding email addresses.
  const fetchLive = async () => {
    const q = encodeURIComponent('select B,D,G,I');
    const url = `https://docs.google.com/spreadsheets/d/${section.dataset.sheetId}/gviz/tq?tqx=out:json&headers=1&tq=${q}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const text = await res.text();
    const table = JSON.parse(text.slice(text.indexOf('(') + 1, text.lastIndexOf(')'))).table;
    const col = (label) => table.cols.findIndex((c) => c.label === label);
    const [n, t, d, p] = ['Name and Surname', 'Presentation title', 'Presentation date', 'Poster link'].map(col);
    if (n < 0 || t < 0 || d < 0) throw new Error('unexpected columns');
    const rows = normalise(table.rows.map((r) => ({
      name: r.c[n]?.v, title: r.c[t]?.v, date: gvizDate(r.c[d]), poster: r.c[p]?.v,
    })));
    if (table.rows.length && !rows.length) throw new Error('no parsable rows'); // keep the snapshot
    return rows;
  };

  if (section && upcomingEl && previousEl) {
    window.addEventListener('resize', positionPoster);
    window.addEventListener('scroll', positionPoster, { capture: true, passive: true });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') hidePoster();
    });
    seminars = fromSnapshot();
    render();
    const refresh = () =>
      fetchLive().then((rows) => { seminars = rows; render(); }).catch(() => {}); // keep the snapshot on failure
    refresh();
    setInterval(render, 30 * 1000);
    setInterval(refresh, 10 * 60 * 1000);
  }

  /* ---------- Photo carousels ---------- */
  document.querySelectorAll('[data-carousel]').forEach((carousel) => {
    const slides = [...carousel.querySelectorAll('[data-photo-slide]')];
    if (!slides.length) return;

    const gallery = carousel.dataset.carousel === 'gallery';
    const narrow = window.matchMedia('(max-width: 760px)');
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dots = carousel.querySelector('.carousel-dots');
    const status = carousel.querySelector('.gallery-status');
    const controls = carousel.querySelector('.gallery-controls');
    const autoplayButton = carousel.querySelector('.gallery-autoplay');
    const track = carousel.querySelector('.gallery-track');
    const previous = carousel.querySelector('.carousel-prev');
    const next = carousel.querySelector('.carousel-next');
    let page = 0;
    let timer;
    let hovering = false;
    let paused = motionPreference.matches;
    let visiblePhotos = [];
    let fades = [];
    let galleryRequest = 0;
    let galleryPages = [];
    let galleryLayout;

    const packGallery = (available, height, gap) => {
      const singlePhoto = narrow.matches;
      const rows = [[]];
      let row = rows[0];
      let rowWidth = 0;
      slides.forEach((slide, index) => {
        const image = slide.querySelector('img');
        const ratio = Number(image.getAttribute('width')) / Number(image.getAttribute('height'));
        const width = height * ratio || available;
        if (row.length && (singlePhoto || (row.length >= 2 && rowWidth + gap + width > available))) {
          row = [];
          rows.push(row);
          rowWidth = 0;
        }
        if (row.length) rowWidth += gap;
        row.push({ slide, index, width });
        rowWidth += width;
      });

      if (!singlePhoto && rows.length > 1 && row.length === 1) {
        rows.pop();
        rows[rows.length - 1].push(row[0]);
      }

      return rows.map((photos) => {
        const totalWidth = photos.reduce((sum, photo) => sum + photo.width, 0);
        const scale = Math.min(1, (available - gap * (photos.length - 1)) / totalWidth);
        let offset = 0;
        return photos.map((photo) => {
          const width = Math.floor(photo.width * scale);
          const position = offset;
          offset += width + gap;
          return { ...photo, width, offset: position, height: singlePhoto ? height : height * scale };
        });
      });
    };

    const renderGallery = (row, fade) => {
      fades.forEach((animation) => animation.cancel());
      fades = [];
      const previousPhotos = visiblePhotos;
      const photos = row.map(({ slide }) => slide);
      visiblePhotos = photos;
      const outgoing = previousPhotos.filter((slide) => !photos.includes(slide));
      row.forEach(({ slide, width, offset, height }) => {
        slide.style.setProperty('--gallery-photo-width', `${width}px`);
        slide.style.setProperty('--gallery-photo-offset', `${offset}px`);
        slide.style.setProperty('--gallery-photo-height', `${height}px`);
      });
      slides.forEach((slide) => {
        const visible = photos.includes(slide);
        slide.hidden = !visible && !(fade && outgoing.includes(slide));
        slide.setAttribute('aria-hidden', String(!visible));
      });
      if (!fade) return;

      const options = { duration: 700, easing: 'ease' };
      photos.filter((slide) => !previousPhotos.includes(slide)).forEach((slide) => {
        fades.push(slide.animate([{ opacity: 0 }, { opacity: 1 }], options));
      });
      outgoing.forEach((slide) => {
        const animation = slide.animate([{ opacity: 1 }, { opacity: 0 }], { ...options, fill: 'forwards' });
        fades.push(animation);
        animation.finished.catch(() => {}).then(() => {
          if (!visiblePhotos.includes(slide)) slide.hidden = true;
          animation.cancel();
        });
      });
    };

    const pageCount = () => gallery ? galleryPages.length : slides.length;
    const show = async (newPage, transition = true) => {
      const count = pageCount();
      page = (newPage + count) % count;
      const row = gallery ? galleryPages[page] : null;
      const first = row ? row[0].index : page;
      const last = first + (row?.length ?? 1);
      if (gallery) {
        const request = ++galleryRequest;
        if (transition) {
          // Decode the new row before hiding or fading the current one.
          await Promise.allSettled(row.map(({ slide }) => {
            const photo = slide.querySelector('img');
            photo.loading = 'eager';
            return photo.decode();
          }));
          if (request !== galleryRequest) return;
        }
        renderGallery(row, transition && !motionPreference.matches);
      } else {
        slides.forEach((slide, i) => {
          slide.classList.toggle('is-active', i === first);
          slide.setAttribute('aria-hidden', String(i !== first));
        });
      }
      if (dots) {
        [...dots.children].forEach((button, i) => {
          button.classList.toggle('is-active', i === first);
          if (i === first) button.setAttribute('aria-current', 'true');
          else button.removeAttribute('aria-current');
        });
      }
      if (status) {
        const range = last === first + 1 ? String(last) : `${first + 1}–${last}`;
        status.textContent = `${range} of ${slides.length}`;
        controls.hidden = count === 1;
      }
    };

    // Both carousels advance automatically and pause during interaction.
    const schedule = () => {
      clearInterval(timer);
      const autoplay = gallery ? !paused : !motionPreference.matches;
      const rotating = autoplay && pageCount() > 1 && !hovering
          && !carousel.matches(':focus-visible') && !carousel.querySelector(':focus-visible')
          && !document.hidden;
      if (status) status.setAttribute('aria-live', rotating ? 'off' : 'polite');
      if (rotating) {
        timer = setInterval(() => show(page + 1), gallery ? 5000 : 10000);
      }
    };
    const go = (newPage) => { show(newPage); schedule(); };

    if (dots) {
      slides.forEach((_, i) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'carousel-dot';
        dot.setAttribute('aria-label', `Show photo ${i + 1}`);
        dot.addEventListener('click', () => go(i));
        dots.append(dot);
      });
    }

    previous.addEventListener('click', () => go(page - 1));
    next.addEventListener('click', () => go(page + 1));
    carousel.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        go(page + (event.key === 'ArrowLeft' ? -1 : 1));
      }
    });

    let touchStart;
    carousel.addEventListener('touchstart', (event) => {
      touchStart = event.touches[0];
    }, { passive: true });
    carousel.addEventListener('touchend', (event) => {
      if (!touchStart) return;
      const { clientX, clientY } = event.changedTouches[0];
      const dx = clientX - touchStart.clientX;
      const dy = clientY - touchStart.clientY;
      touchStart = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(page + (dx < 0 ? 1 : -1));
    }, { passive: true });
    carousel.addEventListener('touchcancel', () => { touchStart = null; });

    carousel.addEventListener('mouseenter', () => { hovering = true; schedule(); });
    carousel.addEventListener('mouseleave', () => { hovering = false; schedule(); });
    carousel.addEventListener('focusin', schedule);
    carousel.addEventListener('focusout', () => queueMicrotask(schedule));
    document.addEventListener('visibilitychange', schedule);

    if (gallery) {
      const updateAutoplayButton = () => {
        const action = paused ? 'Play' : 'Pause';
        autoplayButton.textContent = action;
        autoplayButton.setAttribute('aria-label', `${action} slideshow`);
        schedule();
      };
      autoplayButton.addEventListener('click', () => {
        paused = !paused;
        updateAutoplayButton();
      });
      motionPreference.addEventListener('change', () => {
        paused = motionPreference.matches;
        updateAutoplayButton();
      });
      const reflow = () => {
        const available = track.getBoundingClientRect().width;
        const height = parseFloat(getComputedStyle(slides[0].querySelector('img')).maxHeight);
        const gap = parseFloat(getComputedStyle(track).columnGap);
        const layout = `${available}/${height}/${gap}/${narrow.matches}`;
        if (!available || layout === galleryLayout) return;
        galleryLayout = layout;
        const first = visiblePhotos[0];
        galleryPages = packGallery(available, height, gap);
        const nextPage = galleryPages.findIndex((row) => row.some(({ slide }) => slide === first));
        show(Math.max(0, nextPage), false);
        schedule();
      };
      carousel.classList.add('is-ready');
      reflow();
      new ResizeObserver(reflow).observe(track);
      narrow.addEventListener('change', reflow);
      updateAutoplayButton();
    } else {
      previous.hidden = next.hidden = slides.length === 1;
      carousel.classList.add('is-ready');
      show(0, false);
      schedule();
    }
  });
})();
