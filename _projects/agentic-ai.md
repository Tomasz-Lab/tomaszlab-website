---
layout: project
title: "Gutlas knowledge graph and agentic system"
description: "Agent-assisted knowledge graph retrieval for the Gutlas"
status: ongoing
start_year: 2026
sequence: 9
gadget_no: 27
image: /assets/images/projects/gutlas-knowledge-graph.png
image_alt: "An illustrated large intestine containing a knowledge graph of connected nodes."
members:
  - rund-tawfiq
  - michal-stanowski
  - tomasz-kosciolek
member_buttons: true
collaborators:
  - name: Michał Orzechowski
funding:
  entries:
    - agency: Supported with credits from the Anthropic AI for Science program
      logo: /assets/images/projects/anthropic-logo.svg
      logo_wide: true
    - agency: Computing resources from ACK Cyfronet AGH (PLGINT/2026/020157, Gaia/AIF/101314359, LAIF/AIF/101234208)
      logo: /assets/images/projects/cyfronet-logo.svg
      logo_wide: true
---

We converted Gutlas into a typed knowledge graph in which every value can be traced to the method that produced it, and built an agentic system that answers natural-language questions by querying the graph through a controlled SPARQL interface. Each interaction is mediated through a harness that runs pre-dispatch checks, an ontology gate, and a reporting gate. Graph releases undergo consistency checks, and the agentic system was evaluated through quantitative retrieval and reproducibility experiments.
