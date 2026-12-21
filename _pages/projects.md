---
layout: page
title: projects
permalink: /projects/
description: Research and ventures.
nav: true
nav_order: 3
# Each section lists the project categories it shows, in order. A section with
# subsections shows each category under its own smaller heading.
sections:
  - title: research
    categories: [research]
  - title: ventures
    subsections:
      - title: building in stealth
        category: stealth
      - title: hibernating
        category: hibernating
      - title: retired
        category: retired
---

<!-- pages/projects.md -->
<div class="projects">
{% for section in page.sections %}
  <a id="{{ section.title | slugify }}" href=".#{{ section.title | slugify }}">
    <h2 class="category">{{ section.title }}</h2>
  </a>
  {% if section.subsections %}
    {% for sub in section.subsections %}
      {% assign sub_projects = site.projects | where: "category", sub.category | sort: "importance" %}
      {% if sub_projects.size > 0 %}
      <h3 class="project-subsection">{{ sub.title }}</h3>
      <div class="row row-cols-1 row-cols-md-3">
        {% for project in sub_projects %}
          {% include projects.liquid %}
        {% endfor %}
      </div>
      {% endif %}
    {% endfor %}
  {% else %}
    {% for category in section.categories %}
      {% assign cat_projects = site.projects | where: "category", category | sort: "importance" %}
      <div class="row row-cols-1 row-cols-md-3">
        {% for project in cat_projects %}
          {% include projects.liquid %}
        {% endfor %}
      </div>
    {% endfor %}
  {% endif %}
{% endfor %}
</div>

<style>
  .project-subsection {
    margin: 1.75rem 0 0.75rem;
    font-size: 0.95rem;
    font-weight: 500;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--global-text-color);
  }
</style>
