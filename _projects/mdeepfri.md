---
layout: project
title: "mDeepFRI"
description: "Metagenomic-DeepFRI is a high-performance pipeline for annotating protein sequences with Gene Ontology (GO) terms using DeepFRI."
tech_stack:
  [
    "metagenomics",
    "function prediction",
    "GO",
    "sequence",
    "structure"
  ]
github_url: "https://github.com/Tomasz-Lab/Metagenomic-DeepFRI"
stack: Function prediction methods
image: "/assets/images/projects/fryingpan.png"
sequence: 1
status: ongoing
hide_from_projects: true
start_year: 2024
gadget_no: 17
tool:
  name: Metagenomic-DeepFRI
  description: >-
    A pipeline for predicting protein functions and annotating metagenomic
    gene catalogues with Gene Ontology terms using DeepFRI.
  contributors:
    - Valentyn Bezshapkin
    - Filip Schymik
    - Piotr Kucharski
    - Paweł Szczerbiak
    - Jakub W. Wojciechowski
    - Łukasz M. Szydłowski
    - Tomasz Kościółek
  publications:
    - title: Scaling and democratising structure-based protein function prediction with metagenomic-deepFRI
      url: https://doi.org/10.64898/2026.04.27.720983
      citation: bioRxiv preprint, 2026
---

*A pipeline for annotation of genes with [DeepFRI](https://github.com/flatironinstitute/DeepFRI),
a deep learning model for functional protein annotation with
[Gene Ontology (GO) terms](https://geneontology.org/docs/go-annotations/) and
mapping to [Cluster of Orthologous Groups (COG)](https://www.ncbi.nlm.nih.gov/research/cog) categories.
It incorporates [FoldComp](https://github.com/steineggerlab/foldcomp)
databases of predicted protein structures for fast annotation of
metagenomic gene catalogues.*

## 🔍 Overview

Metagenomic-DeepFRI is a high-performance pipeline for
annotating protein sequences with Gene Ontology (GO) terms using
[DeepFRI](https://github.com/flatironinstitute/DeepFRI),
a deep learning model for functional protein annotation.

Protein function prediction is increasingly important
as sequencing technologies generate vast numbers of novel sequences.
Metagenomic-DeepFRI combines:

- **Structure information** from FoldComp databases (AlphaFold, ESMFold, PDB, etc.)
- **Sequence-based predictions** using DeepFRI's neural networks
- **Fast searches** with MMseqs2 for database alignment
- **Significant speedup** of
[2-12×](https://github.com/Tomasz-Lab/Metagenomic-DeepFRI/blob/main/weight_convert/onnx_vs_tf2.png)
compared to standard DeepFRI implementation.

### 📋 Pipeline stages

1. Search proteins similar to query in PDB and supply `FoldComp` databases
with `MMseqs2`.
2. Find the best alignment among `MMseqs2` hits using `PyOpal`.
3. Align target protein contact map to query protein with unknown structure.
4. Run `DeepFRI` with the structure if found in the database, otherwise run
`DeepFRI` with sequence only.
