---
layout: project
title: "Protein function predictor - DeepFRI2"
description: >-
  We aim at creating a deep learning-based protein function predictor that is an
  upgraded version of deepFRI. We use both protein sequence and structure
  information and predict Gene Ontology terms representing protein functions.
  We are working on being able to predict functions for many proteins that do
  not have functional annotations. Moreover, we are working on making these
  predictions interpretable.
github_url: "https://github.com/Tomasz-Lab/deepFRI2"
github_button_right: true
stack: Function prediction methods
image: "/assets/images/projects/deepfri2-fryingpan-1pzo-color.png"
image_style: icon
sequence: 1
status: ongoing
start_year: 2024
gadget_no: 17
members:
  - pawel-szczerbiak
  - rund-tawfiq
  - jakub-wojciechowski
  - adam-nowak
  - tomasz-kosciolek
member_buttons: true
collaborators:
  - name: ACC Cyfronet AGH
funding:
  agency: Ministry of Science and Higher Education
  grant: MEiN/2023/DIR/3796
  grant_label: contract number
  logo: /assets/images/projects/ministry-science-higher-education-en.png
  logo_wide: true
---

deepFRI2 is an upgraded version of the well-established [deepFRI](https://www.nature.com/articles/s41467-021-23303-9) (*Deep Functional Residue Identification*) framework for predicting protein function using [Gene Ontology](https://geneontology.org/) (GO) terms.

Like its predecessor, deepFRI2 operates in two complementary modes: sequence-based and sequence–structure-based. This dual approach enables robust functional inference in metagenomic settings — where protein structures are often unavailable — as well as structure-informed functional annotation when structural information is available.

- [deepFRI2-trainer](https://github.com/Tomasz-Lab/deepFRI2-trainer) provides tools for training, fine-tuning, and retraining the model.
- [FRIdata](https://github.com/Tomasz-Lab/FRIdata) prepares the model inputs by generating large protein datasets without redundant entries.

While maintaining similar input and output formats, the model architecture has been completely redesigned to incorporate recent advances in the field, particularly the use of protein language models as powerful representations of protein sequences. It consists of two submodules: sequence analyzer (utilizing ESM embeddings and lightweight attention pooling) and structural prober (processing distograms with shallow convolutional network). Signals from both models are merged using an ESM-conditioned gating mechanism. deepFRI2 outputs sequence-, structure-, and fusion-based predictions for each ontology (MF, CC, BP). The architecture is intentionally simple yet robust, enabling accurate functional annotation while maintaining high scalability and interpretability.
