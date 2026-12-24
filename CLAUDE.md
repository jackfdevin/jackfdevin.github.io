# CLAUDE.md

Guidance for AI coding assistants working on this repository. `AGENTS.md` points here.

This is Jack Devin's personal academic site, live at <https://jackfdevin.github.io>. It was made from the al-folio
template ("Use this template", not a fork) and deploys to GitHub Pages. It is a personal site, not the al-folio
template project: the template's own agent rules do not apply here.

## Ground rules

- **The repository is public.** Everything committed, on any branch, and its history can be read by anyone. Never
  commit personal contact details (a personal email address, phone number or home address), private documents or the
  names of private files, credentials or tokens, or details of unannounced work. The only contact detail the site
  shows is the work email already in `_data/socials.yml`.
- **Never invent facts.** No made-up publications, dates, grants, titles, figures or roles. If something is unknown,
  leave a clearly marked placeholder (`[PLACEHOLDER: ...]`) and tell Jack.
- **Jack checks every line of content** before it goes live.
- **Branches.** Work on a draft branch (currently `site-draft`). Pushing to `main` deploys the live site, so merge to
  `main` only when Jack says so. Commit or push only when asked.
- **Writing style for site text:** British English, short sentences, no em dashes, no Oxford comma, no hype words.

## Running the site locally

Ruby 3.3 from Homebrew, gems in `vendor/bundle`. A UTF-8 locale is needed, or the bibliography build fails.

```bash
export LANG=en_GB.UTF-8 LC_ALL=en_GB.UTF-8 PATH=/opt/homebrew/opt/ruby@3.3/bin:/opt/homebrew/bin:$PATH
bundle exec jekyll serve --livereload    # http://localhost:4000/  (no baseurl)
```

`_config.yml` changes need a server restart. Before committing, run `npm run lint:prettier` (fix with
`npx prettier . --write`).

The site's baseurl is empty. Ignore any al-folio documentation that says to use `/al-folio`.

## Where things live

| What                             | File                                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Home page bio and short subtitle | `_pages/about.md`                                                                                                          |
| Career stages on the ECG strip   | `_data/career_beats.yml`                                                                                                   |
| CV page                          | `_data/cv.yml` (rendered by the al_folio_cv gem)                                                                           |
| Publications                     | `_bibliography/papers.bib` (`selected={true}` for the home page)                                                           |
| Projects list                    | `_projects/*.md` (title, one-sentence description, category, optional `redirect`) and the grouping in `_pages/projects.md` |
| Social links                     | `_data/socials.yml`                                                                                                        |
| Site name, description, footer   | `_config.yml`                                                                                                              |

Projects have no pages of their own (`collections.projects.output: false`); they are listed on `/projects/` only.

The CV gem only has templates for standard section names (Education, Experience, Interests and others). Any other
section, such as "Societies and Responsibilities", is rendered from `bullet:` entries, so that section carries its own
inline HTML and a small `<style>` block in `_data/cv.yml`. Keep its date badges in step with the Experience section.

## The ECG strip (home page)

A scroll-drawn lead II ECG under the name, one labelled beat per career stage, with a heart-rate slider.

- `assets/js/ecg-wave.js` is the waveform model, shared by the page and the generator. It follows real timings
  (25 mm/s, 10 mm/mV, QT by Fridericia, PR shortening slightly with rate). Keep it physiologically plausible.
- `scripts/ecg/generate-ecg.mjs` runs the model at the default rate and writes `_data/ecg_trace.json`, so the trace is
  in the HTML without JavaScript. Run `node scripts/ecg/generate-ecg.mjs` after changing the model. The JSON is
  generated: do not edit it by hand.
- `assets/js/ecg.js` draws the trace on scroll (one requestAnimationFrame loop, native scrolling, no libraries) and
  rebuilds it when the rate changes. `assets/css/ecg.css` holds its styles, using the theme's CSS variables so it works
  in light and dark mode.
- `_includes/ecg_strip.liquid` is the markup. `_layouts/about.liquid` is a local copy of al_folio_core's about layout
  that adds the strip when a page sets `ecg: true`.

These two local overrides are deliberate. al-folio's style-contract check (`npm run lint:style-contract`) objects to
`_includes/` and `_layouts/` existing, but that rule is for the al-folio template repository only, and the check only
runs in CI there. Do not move or delete these files to satisfy it. After changing `_layouts/about.liquid`, or after
upgrading al_folio_core, run `bundle exec al-folio upgrade overrides audit` and accept the override again if the
upstream layout changed.

The strip must keep working with reduced motion (no pinning, full trace drawn, captions as a list), with JavaScript
off, and on phones (two beats visible). It must not cause layout shift.

## Checking changes

- Look at affected pages in a browser at desktop and phone widths, in light and dark themes.
- For changes to the ECG strip, check several scroll positions and several rates, plus reduced motion.
- Make sure no page scrolls sideways on a phone.

## Automation on GitHub

- `deploy.yml` builds and publishes to the `gh-pages` branch on pushes to `main`.
- `update-citations.yml` refreshes `_data/citations.yml` from Google Scholar three times a week.
- `render-cv.yml` builds a PDF of the CV when `_data/cv.yml` changes on `main`.
- Dependabot security alerts and updates, and secret scanning with push protection, are on. Several other workflows
  from the template only run on al-folio's own repository and do nothing here.

## al-folio background

The site's layouts, styles and features come from versioned `al_folio_*` gems pinned in `Gemfile` and listed under
`plugins:` in `_config.yml`; both lists must agree. Gem documentation from the template is in `docs/`. Edit gem-owned
files only by adding a local override, as above.
