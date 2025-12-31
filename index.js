
const { addonBuilder } = require("stremio-addon-sdk");
const express = require("express");
const fetch = require("node-fetch");
const cheerio = require("cheerio");

const PORT = process.env.PORT || 7000;

/* ===========================
   SCRAPERS
=========================== */

async function getLetterboxdRating(title) {
  try {
    const searchUrl = `https://letterboxd.com/search/${encodeURIComponent(title)}/`;
    const html = await fetch(searchUrl).then(r => r.text());
    const $ = cheerio.load(html);

    const slug = $(".film-poster").first().attr("data-film-slug");
    if (!slug) return null;

    const filmHtml = await fetch(`https://letterboxd.com${slug}`).then(r => r.text());
    const $$ = cheerio.load(filmHtml);

    return $$(".average-rating").text().trim() || null;
  } catch {
    return null;
  }
}

async function getRottenTomatoesScore(title, year) {
  try {
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(
      `${title} ${year} Rotten Tomatoes`
    )}`;

    const html = await fetch(searchUrl, {
      headers: { "User-Agent": "Mozilla/5.0" }
    }).then(r => r.text());

    const match = html.match(/(\d{1,3})%/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/* ===========================
   SVG POSTER OVERLAY
=========================== */

function generateSVGPoster(posterUrl, scores) {
  const barHeight = 120;

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 1000 1500" preserveAspectRatio="xMidYMid slice">
  <image href="${posterUrl}" width="1000" height="1500"/>
  <rect x="0" y="${1500 - barHeight}" width="1000" height="${barHeight}" fill="rgba(0,0,0,0.75)"/>

  <image href="https://upload.wikimedia.org/wikipedia/commons/5/5b/Rotten_Tomatoes.svg"
         x="120" y="${1500 - barHeight + 30}" width="60" height="60"/>
  <text x="200" y="${1500 - barHeight / 2}" fill="white"
        font-size="48" font-weight="bold" dominant-baseline="middle">
    ${scores.rt ? scores.rt + "%" : "—"}
  </text>

  <image href="https://upload.wikimedia.org/wikipedia/commons/8/89/Letterboxd_logo.svg"
         x="440" y="${1500 - barHeight + 30}" width="60" height="60"/>
  <text x="520" y="${1500 - barHeight / 2}" fill="white"
        font-size="48" font-weight="bold" dominant-baseline="middle">
    ${scores.lb || "—"}
  </text>

  <image href="https://upload.wikimedia.org/wikipedia/commons/6/69/IMDB_Logo_2016.svg"
         x="720" y="${1500 - barHeight + 40}" width="80" height="40"/>
  <text x="820" y="${1500 - barHeight / 2}" fill="white"
        font-size="48" font-weight="bold" dominant-baseline="middle">
    ${scores.imdb || "—"}
  </text>
</svg>
`;
}

/* ===========================
   STREMIO ADDON
=========================== */

const builder = new addonBuilder({
  id: "org.ratings.overlay.svg",
  version: "1.0.0",
  name: "Ratings Poster Overlay (SVG)",
  description: "Letterboxd, Rotten Tomatoes & IMDb ratings baked into posters",
  resources: ["meta"],
  types: ["movie", "series"],
  catalogs: []
});

builder.defineMetaHandler(async ({ type, id }) => {
  const meta = await fetch(
    `https://v3-cinemeta.strem.io/meta/${type}/${id}.json`
  ).then(r => r.json()).then(r => r.meta);

  if (!meta || !meta.poster) return { meta };

  const [lb, rt] = await Promise.all([
    getLetterboxdRating(meta.name),
    getRottenTomatoesScore(meta.name, meta.year)
  ]);

  const imdb = meta.imdbRating ? meta.imdbRating.toString() : null;

  const svg = generateSVGPoster(meta.poster, { lb, rt, imdb });
  meta.poster = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

  return { meta };
});

/* ===========================
   SERVER
=========================== */

const app = express();
app.get("/manifest.json", (req, res) => {
  res.json(builder.getInterface().manifest);
});
app.use(builder.getInterface());

app.listen(PORT, () =>
  console.log(`Addon running at http://localhost:${PORT}/manifest.json`)
);
