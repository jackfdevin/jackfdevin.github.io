---
layout: page
title: projects
permalink: /projects/
description: Research and ventures.
nav: true
nav_order: 3
# Each section lists the project categories it shows, in order. A section with
# subsections shows each category under its own smaller heading. Each project is a
# title and one sentence, from _projects/; `redirect` adds a link to its website.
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

<div class="project-list">
{% for section in page.sections %}
  <h2 class="project-list__section" id="{{ section.title | slugify }}">{{ section.title }}</h2>
  {% if section.subsections %}
    {% assign groups = section.subsections %}
  {% else %}
    {% assign groups = section.categories %}
  {% endif %}
  {% for group in groups %}
    {% if group.category %}
      {% assign category = group.category %}
      <h3 class="project-list__sub">{{ group.title }}</h3>
    {% else %}
      {% assign category = group %}
    {% endif %}
    {% assign items = site.projects | where: "category", category | sort: "importance" %}
    <ul class="project-list__items">
      {% for project in items %}
        <li>
          <span class="project-list__title">{{ project.title }}</span>
          <span class="project-list__desc">{{ project.description }}</span>
          {% if project.redirect %}
            {% assign host = project.redirect | remove: 'https://' | remove: 'http://' | remove: 'www.' | split: '/' | first %}
            <a class="project-list__link" href="{{ project.redirect }}">{{ host }}</a>
          {% endif %}
        </li>
      {% endfor %}
    </ul>
  {% endfor %}
{% endfor %}
</div>

<style>
  .project-list__section {
    margin: 2.5rem 0 0.5rem;
    padding-bottom: 0.35rem;
    font-size: 1.5rem;
    font-weight: 400;
    border-bottom: 1px solid var(--global-divider-color);
  }
  .project-list__section:first-child {
    margin-top: 1rem;
  }
  .project-list__sub {
    margin: 1.5rem 0 0.25rem;
    font-size: 0.8rem;
    font-weight: 500;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--global-text-color);
  }
  .project-list__items {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .project-list__items li {
    padding: 0.6rem 0;
  }
  .project-list__items li + li {
    border-top: 1px solid var(--global-divider-color);
  }
  .project-list__title {
    display: block;
    font-weight: 500;
  }
  .project-list__desc {
    color: var(--global-text-color);
  }
  .project-list__link {
    margin-left: 0.35rem;
    font-size: 0.9em;
    text-decoration: underline;
  }
</style>
