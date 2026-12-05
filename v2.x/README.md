# Flarum 2.x

Production theme tree for Harley's Clan Forum on Flarum 2.x. This is the
Flarum 2 port of the `v1.x/` tree; the forum now runs Flarum 2, so new work
goes here.

## Install

Paste this live import into Flarum's **Appearance → Custom CSS** field:

```css
@import url("https://cdn.jsdelivr.net/gh/markhitchk/hcf@main/v2.x/core/htg.forum.css");
```

Use the URL exactly as shown. Relative imports inside `htg.forum.css` remain
under this same `v2.x/` tree.

For installations that live-sync the body-only header/footer fragments
instead of pasting their full contents, use the guarded importer with an
explicit target:

```html
<script defer src="https://cdn.jsdelivr.net/gh/markhitchk/hcf@main/v2.x/core/fragment-importer.js" data-hcf-fragment="header"></script>
<script defer src="https://cdn.jsdelivr.net/gh/markhitchk/hcf@main/v2.x/core/fragment-importer.js" data-hcf-fragment="footer"></script>
```

Shared branding stays in the repository-level `assets/logos/` folder; there
is no version-local logo copy.

## What changed vs v1.x

- **Core `data-theme` theming.** Flarum 2 sets `data-theme` on `<html>`
  (`light`, `dark`, `light-hc`, `dark-hc`; `auto` is resolved client-side
  before paint). HCF day/night rules use `[data-theme^=light]` /
  `[data-theme^=dark]` prefix selectors so the high-contrast variants are
  covered. `add-ons/day-night-compat.css` was rewritten around this.
- **FoF NightMode removed.** The extension does not exist in this build:
  no `fofnightmodechange` event, no `html.theme-dark` / `html.theme-light`
  classes, and no `meta[name=color-scheme]` theme signal from it. The
  footer theme sync in `core/footer.html` now derives day/night from
  `data-theme` and observes it with a `MutationObserver` on `<html>`,
  still writing `data-hc-theme="day"` / `"night"` on the footer element.
- **SearchModal.** Header search no longer expands an in-header `.Search`
  box; it opens the `SearchModal` component (`.Search` still renders
  inside it). `add-ons/desktop-header-alerts.css` retargets its input and
  results styling to `.SearchModal .Search` and drops the fixed
  width/left-shift header rules.
- **HeaderList dropdowns.** Header dropdowns (notifications/flags) now
  render `.HeaderDropdown` / `.HeaderList` / `.HeaderList-content` /
  `.HeaderList-header` / `.HeaderList-empty`. `add-ons/header-panels.css`
  mirrors the existing `.NotificationList` panel treatment onto the new
  markup; the `.NotificationList` / `.FlagList` rules stay because the
  full-page views still use them.
- **Direct Messages add-on dropped, core Messages styled instead.** The
  old Direct Messages extension is not in Flarum 2, so
  `add-ons/direct-messages.css` and `add-ons/direct-messages-light.css`
  were **not** ported and are not imported anywhere in this tree
  (including the phone `/conversations` section that used to live in
  `add-ons/mobile.css`). Flarum 2 ships a built-in Messages system
  (`flarum-messages`, Dialogs) instead, and `add-ons/messages.css`
  gives it the HCF glass/cyan treatment (dialog list, message stream,
  composer, details/read-by modals, header messages dropdown). It is
  imported by `core/htg.forum.css` on every viewport. Its selectors are
  the class names from the Flarum 2.x `extensions/messages` forum
  stylesheet.
- **Admin theme verified against the 2.0 admin build.** `core/admin.css`
  selectors were checked against the live Flarum 2 admin assets and the
  framework 2.x source. The only dead selector was
  `.ExtensionList-Category` (its 1.x ExtensionsPage is gone); it was
  removed and the card/title treatment retargeted to the 2.0 Extension
  Health Widget (`.ExtensionsWidget`). Everything else — AdminNav,
  AdminHeader, ExtensionPage, modals, alerts — still exists in 2.0.
- **Cookie Consent add-on parked.** The FoF Cookie Consent extension is
  not present in the live Flarum 2 build (no `cc-window` markup or
  extension registration), so `add-ons/cookie-consent.css` is inert. It
  is no longer in the import chain (the selector audit below found all
  61 of its selectors dead in this build); the file stays in the tree,
  and if the extension is installed for Flarum 2 its import can be
  restored in `core/htg.forum.css`. The footer script that watched for
  the consent banner now gives up after 30s instead of observing the
  page forever.
- **Selector audit against the Flarum 2.x source (2026-12-05).** Every
  selector in this tree was checked against the framework 2.x LESS/JS
  source and the live build's compiled forum/admin CSS+JS (full table:
  `flarum2-selector-audit.md` in the parent folder of this repo's
  working copy). 1.8 leftovers that match nothing in 2.x were removed
  or retargeted: `.NotificationList-header/-content/-empty` are now
  `.HeaderList-*` (2.x `NotificationList` is a `HeaderList` subclass),
  `.FlaggedPostsDropdown` is `.FlagsDropdown`, `.Modal-title` is
  `.Modal-header .App-titleControl`, `.DiscussionPage-discussion` is
  `.DiscussionPage-stream`, `.item-logout` merged into `.item-logOut`,
  `.item-erase` is `.item-gdpr-erase`, `.SelectDropdown-menu` is
  `.SelectDropdown .Dropdown-menu`, and the Afrux widget-framework
  anchors (that extension is not installed) were stripped — the
  welcome-box rules now hang off `.welcomebox-widget` itself. After
  the pass, the only dead selectors left in the tree are the parked
  cookie-consent file's.
- **Error pages: validator updated to the current design.** The error
  pages were redesigned before the port (shared FoF Pages CSS +
  `error.css` compatibility shell + `error-loader.js`); the repo
  validator's P3 checks now verify that design's invariants (shell
  imports the shared stylesheets and carries no design rules of its
  own, shells boot the loader, the loader links — never inlines — the
  stylesheet) for both trees, instead of demanding the old standalone
  stylesheet back.
- **Core CSS variables mostly unchanged.** Flarum 2 kept the 1.x variable
  names HCF uses (`--body-bg`, `--control-bg`, `--muted-color`,
  `--text-color`, `--primary-color`, `--shadow-color`,
  `--header-height-phone`, `--border-radius`, `--error-color`,
  `--heading-color`, `--discussion-title-color`). The removed
  `--body-color`, `--control-border` and `--btn-text` are defined by HCF
  itself in `core/htg.desktop.css`, so no change was needed there.
- **Font Awesome 7** is handled by Flarum 2 core; no HCF icon changes
  were needed.
- All internal CDN/repo references were rewritten from `v1.x/` to
  `v2.x/`. Repository-level `assets/logos/` URLs and the HTG logo URLs
  are unchanged.

## Structure

```text
v2.x/
├── add-ons/
│   ├── compact-laptop.css
│   ├── cookie-consent.css
│   ├── day-night-compat.css
│   ├── desktop-header-alerts.css
│   ├── header-panels.css
│   ├── header-stack-fix.css
│   ├── loading-screen.css
│   ├── messages.css
│   ├── mobile-auth-tip.js
│   ├── mobile-auth-tooltip.css
│   ├── mobile.css
│   ├── motion.css
│   └── seasonal/
├── core/
│   ├── admin.css
│   ├── footer.html
│   ├── fragment-importer.js
│   ├── header.html
│   ├── htg.desktop.css
│   └── htg.forum.css
└── pages/
    ├── errors/
    └── fof-pages/
```
