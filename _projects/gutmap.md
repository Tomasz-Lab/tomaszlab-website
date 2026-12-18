---
layout: project
title: "gutMAP: a universal-pipeline atlas of 100,000 human gut metagenomes"
description: >-
  gutMAP reprocesses about 100,000 public human gut shotgun metagenomes through
  one uniform pipeline. It yields comparable taxonomic profiles, gene abundances
  and metagenome-assembled genomes (MAGs) across studies.
status: ongoing
start_year: 2025
sequence: 8
gadget_no: 26
image: /assets/images/projects/gutmap.png
image_alt: "Illustrated human large intestine over a world map, with location pins and microbes."
github_url: https://github.com/Tomasz-Lab/gutMAP
github_button_right: true
members:
  - tomasz-kosciolek
member_buttons: true
collaborators:
  - name: Kinga Zielińska
    group: bioinformatics-research-group
  - name: Piotr Kica
funding:
  agency: Ministry of Science and Higher Education
  grant: MEiN/2023/DIR/3796
  grant_label: contract number
  logo: /assets/images/projects/ministry-science-higher-education-en.png
  logo_wide: true
---

Public human gut metagenomes are plentiful, but studies are processed with different tools and reference databases, which makes cross-cohort comparison unreliable. gutMAP removes that variability. We collected about 100,000 human gut shotgun metagenomes from public archives, curated their metadata, and processed all of them with a single workflow.

The workflow converts reads with fasterq-dump and runs quality control with fastp. It removes human reads by mapping to hg38 with bowtie2, then assembles each sample with MEGAHIT. Three parallel branches follow:

1. **Taxonomic profiling:** Sylph against GTDB r226.
2. **Gene-level profiling:** Bakta annotation, a CD-HIT non-redundant gene catalog, bwa-mem2 read alignment and TPM-normalised gene abundances.
3. **Genome-resolved analysis:** read mapping and MetaBAT2 binning, with CheckM quality assessment and GTDB-Tk classification, giving filtered MAGs.

The result is a harmonised set of taxonomic profiles, gene abundance tables and MAGs, plus curated sample metadata. It supports cross-study analyses, benchmarking against existing resources (CMD, SPIRE, METALOG), and training of machine-learning and foundation models.
