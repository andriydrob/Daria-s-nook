ALTER TYPE "public"."book_source" ADD VALUE 'google' BEFORE 'user';--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "page_count" smallint;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "isbn13" text;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "publisher" text;--> statement-breakpoint
CREATE INDEX "books_isbn13_idx" ON "books" USING btree ("isbn13");