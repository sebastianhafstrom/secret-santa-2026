# Julklappslotteriet 2026

Secret Santa for 5 people: each person gives gifts to 2 others and receives from 2. Nobody draws themselves.

- `index.html` is the page. It decrypts your two names using the secret code in your personal link (the part after `#`).
- `data.json` holds the encrypted draw. You can't read it without the links.
- `draw.mjs` runs the draw (`node draw.mjs`) and checks it without showing any names (`node draw.mjs --verify`).
- `node --test` runs the tests for the draw rules and the encryption.
- `links.txt` holds the personal links. It is **never committed**.
