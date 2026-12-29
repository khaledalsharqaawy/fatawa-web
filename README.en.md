# Fatawa Encyclopedia — web edition

[النسخة العربية](README.md)

A static website (HTML, CSS and JavaScript) that shows the index of the Fatawa encyclopedia: **56,035 fatwas** from "Islam Question and Answer" and "Ibn Baz fatwas", in **479 sections**. Search by word, by number, and by voice, all inside the browser itself.

By Khaled Alsharqaawy.

## How to run it

1. **Without internet:** open `index.html` with a double click, or drag it onto the browser. All files are local, so browsing and search work offline.

2. **On GitHub Pages:** upload the contents of this folder (`index.html` at the root together with `style.css`, `app.js` and the `data` folder) to a repository, then in Settings go to Pages, then Deploy from a branch, then `main` and `/ (root)`. There is no build step and no other setting.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page |
| `style.css` | The styling |
| `app.js` | The logic: browsing, search, number, voice |
| `data/sections.js` | The section tree |
| `data/questions.js` | The fatwa titles (56,035) |
| `data/baz.js` | The Ibn Baz fatwa links |

## Accessibility

- Arabic, right to left, with headings and buttons that have clear names, and full keyboard navigation.
- Search results are announced to the screen reader through `aria-live`, and focus moves to the results heading.
- Shortcuts: `/` for search, and `Esc` to go back one section up.
- Voice search uses the Web Speech API (Chrome and Edge). If the browser does not support it the button disappears and typing still works normally. Voice recognition itself needs the internet in most browsers.

## An important note

The site holds the fatwa titles and their links only. The fatwa text is read from the original site in a new tab, because a browser does not allow one page to read pages from other sites (CORS). Ibn Baz fatwas are for personal use, and republishing them is not allowed.

## License

All rights reserved to its author.
