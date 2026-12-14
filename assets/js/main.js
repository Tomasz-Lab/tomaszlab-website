document.addEventListener('DOMContentLoaded', () => {
  const siteHeader = document.getElementById('site-header');
  const navToggle = document.querySelector('.nav-toggle');
  const primaryNav = document.getElementById('primary-nav');
  const researchNav = document.querySelector('.nav-research');
  const researchToggle = researchNav?.querySelector('.nav-submenu-toggle');
  const researchSubmenu = document.getElementById('research-submenu');
  const mobileNav = window.matchMedia('(max-width: 1100px)');

  const setResearchOpen = (open) => {
    researchToggle.setAttribute('aria-expanded', String(open));
    researchSubmenu.hidden = !open;
  };

  const setHeaderState = () => {
    if (!siteHeader) {
      return;
    }

    if (window.scrollY > 10) {
      siteHeader.classList.add('is-scrolled');
    } else {
      siteHeader.classList.remove('is-scrolled');
    }
  };

  setHeaderState();
  window.addEventListener('scroll', setHeaderState, { passive: true });

  if (navToggle && primaryNav) {
    navToggle.addEventListener('click', () => {
      const expanded = navToggle.getAttribute('aria-expanded') === 'true';
      navToggle.setAttribute('aria-expanded', String(!expanded));
      primaryNav.classList.toggle('is-open', !expanded);
      if (expanded && researchToggle) setResearchOpen(false);
    });

    primaryNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        navToggle.setAttribute('aria-expanded', 'false');
        primaryNav.classList.remove('is-open');
        if (researchToggle) setResearchOpen(false);
      });
    });

    document.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }

      if (!primaryNav.contains(target) && !navToggle.contains(target)) {
        navToggle.setAttribute('aria-expanded', 'false');
        primaryNav.classList.remove('is-open');
      }
    });
  }

  if (researchToggle && researchSubmenu) {
    researchToggle.addEventListener('click', () => setResearchOpen(researchSubmenu.hidden));
    researchNav.addEventListener('pointerenter', (event) => {
      if (!mobileNav.matches && event.pointerType === 'mouse') setResearchOpen(true);
    });
    researchNav.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse' && !mobileNav.matches
          && !researchNav.querySelector(':focus-visible')) setResearchOpen(false);
    });
    researchNav.addEventListener('focusout', (event) => {
      if (!researchNav.contains(event.relatedTarget) && (mobileNav.matches || !researchNav.matches(':hover'))) {
        setResearchOpen(false);
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || researchSubmenu.hidden) return;
      if (researchSubmenu.contains(document.activeElement)) researchToggle.focus();
      setResearchOpen(false);
    });
    document.addEventListener('click', (event) => {
      if (!researchNav.contains(event.target)) setResearchOpen(false);
    });
    mobileNav.addEventListener('change', () => setResearchOpen(false));
  }

  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (event) => {
      const href = anchor.getAttribute('href');
      if (!href || href === '#') {
        return;
      }

      const target = document.querySelector(href);
      if (!target) {
        return;
      }

      event.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  const projectTabs = Array.from(document.querySelectorAll('.project-filter [role="tab"]'));

  const selectProjectTab = (selectedTab) => {
    projectTabs.forEach((tab) => {
      const selected = tab === selectedTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      tab.classList.toggle('is-active', selected);
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    });
  };

  const activateProjectTab = (tab) => {
    selectProjectTab(tab);
    const url = new URL(location.href);
    if (tab.id === 'completed-tab') {
      url.searchParams.set('status', 'completed');
    } else {
      url.searchParams.delete('status');
    }
    history.replaceState(history.state, '', url);
  };

  const requestedStatus = new URLSearchParams(location.search).get('status');
  const completedProjectTab = projectTabs.find((tab) => tab.id === 'completed-tab');
  if (requestedStatus === 'completed' && completedProjectTab) {
    selectProjectTab(completedProjectTab);
  }

  projectTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateProjectTab(tab));
    tab.addEventListener('keydown', (event) => {
      const last = projectTabs.length - 1;
      const destinations = {
        ArrowLeft: (index + last) % projectTabs.length,
        ArrowRight: (index + 1) % projectTabs.length,
        Home: 0,
        End: last,
      };
      if (!Object.hasOwn(destinations, event.key)) return;

      event.preventDefault();
      const nextTab = projectTabs[destinations[event.key]];
      activateProjectTab(nextTab);
      nextTab.focus();
    });
  });

  document.querySelectorAll('.member-grid .member-card').forEach((card) => {
    if (!(card instanceof HTMLDetailsElement)) {
      return;
    }

    card.addEventListener('toggle', () => {
      if (!card.open) {
        return;
      }

      document.querySelectorAll('.member-grid .member-card[open]').forEach((other) => {
        if (other !== card) {
          other.removeAttribute('open');
        }
      });

      card.scrollIntoView({ block: 'nearest' });
    });
  });

  const revealNodes = document.querySelectorAll('.reveal');
  if (!revealNodes.length) {
    return;
  }

  const observer = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }

        entry.target.classList.add('in-view');
        obs.unobserve(entry.target);
      });
    },
    {
      threshold: 0.14,
      rootMargin: '0px 0px -8% 0px',
    },
  );

  revealNodes.forEach((node, index) => {
    if (!(node instanceof HTMLElement)) {
      return;
    }

    if (!node.style.transitionDelay) {
      node.style.transitionDelay = `${Math.min(index * 32, 260)}ms`;
    }

    observer.observe(node);
  });
});

// Publications: keep the abstract toggle label in step, and open a member card when its link (#slug) is followed.
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.pub-abstract').forEach((details) => {
    const summary = details.querySelector('summary');
    details.addEventListener('toggle', () => {
      summary.textContent = details.open ? 'Hide abstract' : 'Show abstract';
    });
  });

  const openFromHash = () => {
    if (!location.hash) return;
    let slug;
    try {
      slug = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    const direct = document.getElementById(slug);
    const el = direct || document.querySelector(`.member-card[data-previous-slug="${CSS.escape(slug)}"]`);
    if (el && el.tagName === 'DETAILS') el.open = true;
    if (el && !direct) el.scrollIntoView();
  };
  window.addEventListener('hashchange', openFromHash);
  openFromHash();
});
