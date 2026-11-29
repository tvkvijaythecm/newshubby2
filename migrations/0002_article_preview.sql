-- Longer reading preview: the opening paragraphs of an aggregated story (plain text, JSON array).
-- Capped at ~200 words by the aggregator; the rest of the story stays on the publisher's site.
ALTER TABLE articles ADD COLUMN preview TEXT NOT NULL DEFAULT '[]' CHECK (length(preview) <= 4000);
