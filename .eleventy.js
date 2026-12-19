const pluginRss = require("@11ty/eleventy-plugin-rss");
const config = require("./lib/config");
const db = require("./lib/db");

module.exports = function (eleventyConfig) {
  eleventyConfig.addGlobalData("podcastData", () => {
    const rows = db.all();
    db.close();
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
