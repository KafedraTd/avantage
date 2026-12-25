CREATE TABLE "board_hidden_sticker_filters" (
    "project_id" UUID NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "filter_key" TEXT NOT NULL,
    PRIMARY KEY ("project_id", "filter_key")
);
