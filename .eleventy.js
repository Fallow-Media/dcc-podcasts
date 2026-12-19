const pluginRss = require("@11ty/eleventy-plugin-rss");
const config = require("./lib/config");
const db = require("./lib/db");
const fs = require("fs");
const path = require("path");

// Parses a whisper.cpp VTT into cues, grouped into ~60-second paragraphs.
function transcriptParagraphs(vtt) {
  const toSec = (t) => t.split(":").reduce((acc, v) => acc * 60 + parseFloat(v), 0);
  const cues = [];
  for (const block of vtt.split(/\n\s*\n/)) {
    const m = block.match(/(\d[\d:.]+) --> [\d:.]+\n([\s\S]+)/);
    if (m) cues.push({ start: toSec(m[1]), text: m[2].replace(/\s+/g, " ").trim() });
  }
  const paras = [];
  for (const cue of cues) {
    const last = paras[paras.length - 1];
    if (last && cue.start - last.start < 60) last.text += " " + cue.text;
    else paras.push({ ...cue });
  }
  return paras;
}

module.exports = function (eleventyConfig) {
  eleventyConfig.addGlobalData("podcastData", () => {
    const rows = db.all();
    db.close();
    for (const row of rows) {
      const vtt = path.join(config.TRANSCRIPTS_DIR, `${row.activity_id}.vtt`);
      row.hasTranscript = fs.existsSync(vtt);
      row.transcript = row.hasTranscript ? transcriptParagraphs(fs.readFileSync(vtt, "utf8")) : null;
    }
    return rows;
  });

  eleventyConfig.addGlobalData("site", {
    url: config.SITE_URL,
    feedUrl: `${config.SITE_URL}/feed.xml`,
    // Set NEW_FEED_URL after a move to tell podcast apps the feed has moved (itunes:new-feed-url).
    newFeedUrl: process.env.NEW_FEED_URL || null,
  });

  eleventyConfig.addPassthroughCopy({
    "static/src/css": "css",
    "static/src/council-pods-test-image.jpg": "council-pods-test-image.jpg",
    "data/transcripts/*.vtt": "transcripts",
    "data/transcripts/*.txt": "transcripts",
  });

  eleventyConfig.addFilter("timestamp", (sec) => {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
    const pad = (n) => String(n).padStart(2, "0");
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  });

  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Dublin", dateStyle: "medium", timeStyle: "short",
  });
  eleventyConfig.addFilter("podcastDate", (date) => dateFormat.format(new Date(date)));

  eleventyConfig.addFilter("feedDate", (date) =>
    (date ? new Date(date) : new Date()).toUTCString()
  );

  // The council's description is "Title\nDate\nLocation"; location may be missing.
  eleventyConfig.addFilter("podcastLocation", (content) =>
    (content || "").split("\n")[2]?.trim() || ""
  );

  eleventyConfig.addPlugin(pluginRss);

  eleventyConfig.addNunjucksGlobal("now", () => new Date().toUTCString());

  return {
    dir: {
      input: "static/src",
      output: "static/dist",
    },
  };
};
