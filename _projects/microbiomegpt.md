---
layout: project
title: "microbiomeGPT - generative foundation model of the human gut microbiome"
description: >-
  MicrobiomeGPT is a generative foundation model of the human gut microbiome,
  trained on shotgun metagenomic data to support digital twin development and
  biomedical applications. By integrating taxonomic and functional information,
  the model will enable the prediction of microbiome dynamics, simulation of
  interventions, biomarker discovery and clinical decision support.
status: ongoing
start_year: 2026
sequence: 0
gadget_no: 21
github_url: https://github.com/Tomasz-Lab/microbiomeGPT-benchmarks
github_button_right: true
image: /assets/images/projects/microbiomegpt-digital-twin.png
image_alt: "Two mirrored gut outlines containing microbes and a network of connected nodes."
members:
  - piotr-urbanczyk
  - jakub-lechowski
  - joachim-grys
  - tomasz-kosciolek
member_buttons: true
collaborators:
  - group: szczurek-lab
    affiliation: Institute of AI for Health, Helmholtz Munich, Neuherberg, Germany
  - group: org-lab
  - name: Diagnostyka
funding:
  agency: Foundation for Polish Science (FNP), FIRST TEAM program
  grant: FENG.02.02-IP.05-0158/25
  logo: /assets/images/projects/fnp-logo.png
  logo_wide: true
---

The model combines a taxonomic layer derived from raw metagenomic sequences (MetaPhlAn) with a functional layer. We will test two sources for the functional layer: HUMAnN profiles of metabolic pathways and enzymes (MetaCyc), and DeepFRI protein-function predictions from DNA and amino-acid sequences. DeepFRI also covers proteins that homology-based annotation misses.

microbiomeGPT will be trained on metagenomic datasets spanning different populations and health conditions. The team will use the model to identify disease-associated microbiome signatures and distinguish patterns shared across individuals from those specific to each person. These profiles will form the basis of personalized digital twins of the gut microbiome.

The digital twins will be refined and evaluated using longitudinal patient data to predict microbiome changes, simulate “what-if” interventions involving diet, probiotics and antibiotics, and assess disease risk. The project also includes a platform that makes these capabilities available to users.
