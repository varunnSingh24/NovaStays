-- Homepage editor: mark chapters whose photo slots have unpublished changes.
ALTER TABLE "HomeChapter" ADD COLUMN "photosDraft" BOOLEAN NOT NULL DEFAULT false;
